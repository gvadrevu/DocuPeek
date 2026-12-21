import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js';
import DOMPurify from 'dompurify';
import katex from 'katex';
import mermaid from 'mermaid';
import type { WebviewToHostMessage } from '../../types/messages';

export interface RendererContext {
  container: HTMLElement;
  controls: HTMLElement;
  postToHost: (msg: WebviewToHostMessage) => void;
  isDarkTheme: () => boolean;
}

interface TocItem {
  id: string;
  level: number;
  text: string;
}

let mermaidInitializedForTheme: boolean | null = null;
let mermaidCounter = 0;

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Replaces $$...$$ (display) and $...$ (inline) math expressions outside fenced/inline code with KaTeX HTML.
 */
function renderMathExpressions(markdown: string): string {
  const codeSegments: string[] = [];
  const shielded = markdown.replace(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g, (match) => {
    const idx = codeSegments.push(match) - 1;
    return `@@DP_CODE_${idx}@@`;
  });

  const withDisplayMath = shielded.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => {
    try {
      return `\n<div class="dp-katex-display">${katex.renderToString(expr.trim(), {
        displayMode: true,
        throwOnError: false,
      })}</div>\n`;
    } catch {
      return `$$${expr}$$`;
    }
  });

  const withInlineMath = withDisplayMath.replace(
    /(^|[^\\$])\$([^\n$]+?)\$/g,
    (full, prefix: string, expr: string) => {
      if (/^\s|\s$/.test(expr) || /^\d/.test(expr) && !/[a-zA-Z\\^_=+\-*/]/.test(expr)) {
        return full;
      }
      try {
        return `${prefix}${katex.renderToString(expr.trim(), {
          displayMode: false,
          throwOnError: false,
        })}`;
      } catch {
        return full;
      }
    }
  );

  return withInlineMath.replace(/@@DP_CODE_(\d+)@@/g, (_m, i: string) => codeSegments[Number(i)]);
}

function resolveRelativeImageUrl(src: string, baseUri?: string): string {
  if (!baseUri) return src;
  if (/^(https?:|data:|vscode-webview-resource:|#)/i.test(src)) return src;
  const cleanedBase = baseUri.endsWith('/') ? baseUri : `${baseUri}/`;
  try {
    return new URL(src, cleanedBase).toString();
  } catch {
    return src;
  }
}

export async function renderMarkdown(
  ctx: RendererContext,
  text: string,
  baseUri?: string
): Promise<() => void> {
  const { container, controls, postToHost, isDarkTheme } = ctx;
  const toc: TocItem[] = [];
  const usedIds = new Map<string, number>();

  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
    highlight(str: string, lang: string): string {
      if (lang === 'mermaid') {
        const id = `dp-mermaid-${++mermaidCounter}`;
        return `<pre class="dp-mermaid-source" data-mermaid-id="${id}">${escapeHtml(str)}</pre>`;
      }
      const validLang = lang && hljs.getLanguage(lang) ? lang : '';
      const highlighted = validLang
        ? hljs.highlight(str, { language: validLang, ignoreIllegals: true }).value
        : hljs.highlightAuto(str).value;
      const label = validLang ? escapeHtml(validLang) : 'text';
      return `<div class="dp-code-wrap"><div class="dp-code-header"><span class="dp-code-lang">${label}</span><button type="button" class="dp-copy-btn" data-copy-code="true">Copy</button></div><pre class="hljs"><code>${highlighted}</code></pre></div>`;
    },
  });

  // Override default fence wrapping when highlight() returns our custom HTML
  const defaultFence = md.renderer.rules.fence?.bind(md.renderer.rules);
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const info = token.info.trim().split(/\s+/)[0];
    if (info === 'mermaid') {
      const id = `dp-mermaid-${++mermaidCounter}`;
      return `<div class="dp-mermaid-container" data-mermaid-id="${id}" data-mermaid-src="${escapeHtml(token.content)}"><div class="dp-mermaid-loading">Rendering diagram…</div></div>`;
    }
    if (options.highlight) {
      return options.highlight(token.content, info, '') || '';
    }
    return defaultFence ? defaultFence(tokens, idx, options, env, self) : '';
  };

  // Capture headings into TOC & assign unique IDs
  const defaultHeadingOpen = md.renderer.rules.heading_open?.bind(md.renderer.rules);
  md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const next = tokens[idx + 1];
    const level = Number(token.tag.slice(1));
    const headingText = next?.children?.map((c) => c.content).join('') || next?.content || '';
    const baseSlug = slugify(headingText) || `section-${toc.length + 1}`;
    const count = usedIds.get(baseSlug) ?? 0;
    usedIds.set(baseSlug, count + 1);
    const id = count === 0 ? baseSlug : `${baseSlug}-${count}`;
    token.attrSet('id', id);
    if (level <= 4 && headingText.trim()) {
      toc.push({ id, level, text: headingText.trim() });
    }
    return defaultHeadingOpen
      ? defaultHeadingOpen(tokens, idx, options, env, self)
      : self.renderToken(tokens, idx, options);
  };

  // Rewrite relative image paths against document baseUri
  const defaultImage = md.renderer.rules.image?.bind(md.renderer.rules);
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const srcIdx = token.attrIndex('src');
    if (srcIdx >= 0 && token.attrs) {
      token.attrs[srcIdx][1] = resolveRelativeImageUrl(token.attrs[srcIdx][1], baseUri);
    }
    return defaultImage ? defaultImage(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options);
  };

  const preprocessed = renderMathExpressions(text);
  const rawHtml = md.render(preprocessed);

  const sanitizedHtml = DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: ['data-mermaid-id', 'data-mermaid-src', 'data-copy-code', 'target', 'rel'],
    ALLOW_DATA_ATTR: true,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|data|vscode-webview-resource):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i,
  });

  // Preserve previous scroll & TOC open state on live edits
  const prevScroll = container.querySelector('.dp-md-main')?.scrollTop ?? 0;
  let tocOpen = toc.length > 0;

  container.innerHTML = '';
  const layout = document.createElement('div');
  layout.className = 'dp-md-layout';

  const sidebar = document.createElement('aside');
  sidebar.className = tocOpen ? 'dp-md-toc' : 'dp-md-toc dp-hidden';
  sidebar.setAttribute('aria-label', 'Table of contents');

  const tocHeader = document.createElement('div');
  tocHeader.className = 'dp-sidebar-header';
  tocHeader.textContent = 'Contents';
  sidebar.appendChild(tocHeader);

  if (toc.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'dp-muted-note';
    empty.textContent = 'No headings found.';
    sidebar.appendChild(empty);
  } else {
    const list = document.createElement('nav');
    list.className = 'dp-toc-list';
    for (const item of toc) {
      const link = document.createElement('a');
      link.href = `#${item.id}`;
      link.className = `dp-toc-item dp-toc-l${item.level}`;
      link.textContent = item.text;
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const target = article.querySelector<HTMLElement>(`#${CSS.escape(item.id)}`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      list.appendChild(link);
    }
    sidebar.appendChild(list);
  }

  const mainPane = document.createElement('div');
  mainPane.className = 'dp-md-main';

  const article = document.createElement('article');
  article.className = 'dp-md-body';
  article.innerHTML = sanitizedHtml;

  // Bind external links & copy buttons
  article.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const copyBtn = target.closest<HTMLButtonElement>('button[data-copy-code]');
    if (copyBtn) {
      const codeEl = copyBtn.closest('.dp-code-wrap')?.querySelector('code');
      const codeText = codeEl?.textContent ?? '';
      void navigator.clipboard.writeText(codeText).then(() => {
        const prev = copyBtn.textContent;
        copyBtn.textContent = 'Copied';
        setTimeout(() => {
          copyBtn.textContent = prev ?? 'Copy';
        }, 1400);
      });
      return;
    }

    const anchor = target.closest<HTMLAnchorElement>('a[href]');
    if (anchor) {
      const href = anchor.getAttribute('href') ?? '';
      if (href.startsWith('#')) {
        event.preventDefault();
        const heading = article.querySelector<HTMLElement>(`#${CSS.escape(href.slice(1))}`);
        heading?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (/^(https?:|mailto:)/i.test(href)) {
        event.preventDefault();
        postToHost({ type: 'openExternal', url: href });
      }
    }
  });

  mainPane.appendChild(article);
  layout.appendChild(sidebar);
  layout.appendChild(mainPane);
  container.appendChild(layout);

  // Restore scroll position after live Markdown sync
  mainPane.scrollTop = prevScroll;

  // Toolbar controls: TOC toggle + zoom
  let zoom = 100;
  controls.innerHTML = '';

  const tocBtn = document.createElement('button');
  tocBtn.type = 'button';
  tocBtn.className = 'dp-btn';
  tocBtn.textContent = tocOpen ? 'Hide TOC' : 'Show TOC';
  tocBtn.addEventListener('click', () => {
    tocOpen = !tocOpen;
    sidebar.classList.toggle('dp-hidden', !tocOpen);
    tocBtn.textContent = tocOpen ? 'Hide TOC' : 'Show TOC';
  });

  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'dp-btn';
  zoomOutBtn.textContent = '−';
  zoomOutBtn.title = 'Zoom Out';

  const zoomReadout = document.createElement('span');
  zoomReadout.className = 'dp-readout';
  zoomReadout.textContent = `${zoom}%`;

  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'dp-btn';
  zoomInBtn.textContent = '+';
  zoomInBtn.title = 'Zoom In';

  const applyZoom = (next: number) => {
    zoom = Math.max(70, Math.min(180, next));
    article.style.fontSize = `${(zoom / 100) * 15}px`;
    zoomReadout.textContent = `${zoom}%`;
  };
  zoomOutBtn.addEventListener('click', () => applyZoom(zoom - 10));
  zoomInBtn.addEventListener('click', () => applyZoom(zoom + 10));

  controls.append(tocBtn, zoomOutBtn, zoomReadout, zoomInBtn);

  // Render Mermaid diagrams offline
  const mermaidNodes = Array.from(
    article.querySelectorAll<HTMLElement>('.dp-mermaid-container')
  );
  if (mermaidNodes.length > 0) {
    const dark = isDarkTheme();
    if (mermaidInitializedForTheme !== dark) {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: dark ? 'dark' : 'default',
      });
      mermaidInitializedForTheme = dark;
    }

    for (const node of mermaidNodes) {
      const id = node.dataset.mermaidId || `dp-mermaid-${++mermaidCounter}`;
      const source = node.dataset.mermaidSrc || '';
      try {
        const { svg } = await mermaid.render(id, source);
        node.innerHTML = DOMPurify.sanitize(svg, {
          USE_PROFILES: { svg: true, svgFilters: true },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        node.innerHTML = `<pre class="dp-inline-error">Mermaid diagram error: ${escapeHtml(message)}</pre>`;
      }
    }
  }

  return () => {
    // No persistent listeners attached to window.
  };
}
