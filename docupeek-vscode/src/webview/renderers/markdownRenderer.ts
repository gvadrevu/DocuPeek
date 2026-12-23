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

let mermaidInitializedKey: string | null = null;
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
      if (/^\s|\s$/.test(expr) || (/^\d/.test(expr) && !/[a-zA-Z\\^_=+\-*/]/.test(expr))) {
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

/**
 * Converts GitHub/Word-style callouts (> [!NOTE], > [!TIP], etc.) and task list checkboxes into styled HTML.
 */
function enhanceDocumentHtml(root: HTMLElement): void {
  // Task list checkboxes: - [x] / - [ ]
  root.querySelectorAll('li').forEach((li) => {
    const first = li.firstChild;
    if (!first) return;
    const textNode =
      first.nodeType === Node.ELEMENT_NODE && (first as Element).tagName === 'P'
        ? first.firstChild
        : first;
    if (textNode && textNode.nodeType === Node.TEXT_NODE) {
      const val = textNode.nodeValue ?? '';
      const match = val.match(/^\[( |x|X)\]\s+/);
      if (match) {
        const checked = match[1].toLowerCase() === 'x';
        textNode.nodeValue = val.slice(match[0].length);
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = checked;
        checkbox.disabled = true;
        checkbox.className = 'dp-task-checkbox';
        li.classList.add('dp-task-item');
        if (checked) li.classList.add('dp-task-done');
        if (first.nodeType === Node.ELEMENT_NODE && (first as Element).tagName === 'P') {
          first.insertBefore(checkbox, first.firstChild);
        } else {
          li.insertBefore(checkbox, li.firstChild);
        }
      }
    }
  });

  // Alert callouts inside blockquotes: > [!NOTE], > [!TIP], > [!IMPORTANT], > [!WARNING], > [!CAUTION]
  const calloutTitles: Record<string, string> = {
    NOTE: 'Note',
    TIP: 'Tip',
    IMPORTANT: 'Important',
    WARNING: 'Warning',
    CAUTION: 'Caution',
  };

  root.querySelectorAll('blockquote').forEach((bq) => {
    const firstP = bq.querySelector(':scope > p');
    if (!firstP) return;
    const match = (firstP.innerHTML ?? '').match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br\s*\/?>|\n)?/i);
    if (!match) return;
    const kind = match[1].toUpperCase();
    firstP.innerHTML = firstP.innerHTML.slice(match[0].length);
    bq.classList.add('dp-callout', `dp-callout-${kind.toLowerCase()}`);
    const label = document.createElement('div');
    label.className = 'dp-callout-title';
    label.textContent = calloutTitles[kind] ?? kind;
    bq.insertBefore(label, bq.firstChild);
  });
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

function computeDocStats(text: string, headingCount: number, diagramCount: number) {
  const plain = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`[\]()-]/g, ' ')
    .trim();
  const words = plain ? plain.split(/\s+/).length : 0;
  const minutes = Math.max(1, Math.ceil(words / 220));
  return { words, minutes, headingCount, diagramCount };
}

export async function renderMarkdown(
  ctx: RendererContext,
  text: string,
  baseUri?: string
): Promise<() => void> {
  const { container, controls, postToHost, isDarkTheme } = ctx;
  const toc: TocItem[] = [];
  const usedIds = new Map<string, number>();
  const mermaidSources = new Map<string, string>();

  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
    highlight(str: string, lang: string): string {
      const validLang = lang && hljs.getLanguage(lang) ? lang : '';
      const highlighted = validLang
        ? hljs.highlight(str, { language: validLang, ignoreIllegals: true }).value
        : hljs.highlightAuto(str).value;
      const label = validLang ? escapeHtml(validLang) : 'text';
      return `<div class="dp-code-wrap"><div class="dp-code-header"><span class="dp-code-lang">${label}</span><button type="button" class="dp-copy-btn" data-copy-code="true">Copy</button></div><pre class="hljs"><code>${highlighted}</code></pre></div>`;
    },
  });

  // Intercept fenced mermaid blocks & store raw source in a Map (avoids attribute escaping issues)
  const defaultFence = md.renderer.rules.fence?.bind(md.renderer.rules);
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const info = token.info.trim().split(/\s+/)[0].toLowerCase();
    if (info === 'mermaid') {
      const id = `dp-mermaid-${++mermaidCounter}`;
      mermaidSources.set(id, token.content.trim());
      return `<figure class="dp-diagram-card" data-mermaid-id="${id}">
        <figcaption class="dp-diagram-header">
          <span class="dp-diagram-label">Diagram</span>
          <div class="dp-diagram-actions">
            <button type="button" class="dp-copy-btn" data-toggle-diagram="true">Source</button>
            <button type="button" class="dp-copy-btn" data-copy-svg="true">Copy SVG</button>
          </div>
        </figcaption>
        <div class="dp-mermaid-stage" data-stage-id="${id}">
          <div class="dp-mermaid-loading">Rendering diagram…</div>
        </div>
        <pre class="dp-mermaid-raw dp-hidden"><code>${escapeHtml(token.content.trim())}</code></pre>
      </figure>`;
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
    ADD_ATTR: [
      'data-mermaid-id',
      'data-stage-id',
      'data-copy-code',
      'data-toggle-diagram',
      'data-copy-svg',
      'target',
      'rel',
    ],
    ALLOW_DATA_ATTR: true,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|data|vscode-webview-resource):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i,
  });

  // Preserve previous scroll, TOC, and Paper mode across live Markdown edits
  const prevMain = container.querySelector<HTMLElement>('.dp-md-main');
  const prevScroll = prevMain?.scrollTop ?? 0;
  let tocOpen = container.dataset.dpTocOpen ? container.dataset.dpTocOpen === 'true' : toc.length > 0;
  let paperMode = container.dataset.dpPaperMode ? container.dataset.dpPaperMode === 'true' : true;

  container.innerHTML = '';
  const layout = document.createElement('div');
  layout.className = paperMode ? 'dp-md-layout dp-md-paper-mode' : 'dp-md-layout';

  const sidebar = document.createElement('aside');
  sidebar.className = tocOpen ? 'dp-md-toc' : 'dp-md-toc dp-hidden';
  sidebar.setAttribute('aria-label', 'Table of contents');

  const tocHeader = document.createElement('div');
  tocHeader.className = 'dp-sidebar-header';
  tocHeader.textContent = 'Document Outline';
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

  const paperSheet = document.createElement('div');
  paperSheet.className = 'dp-md-paper';

  const stats = computeDocStats(text, toc.length, mermaidSources.size);
  const metaBar = document.createElement('div');
  metaBar.className = 'dp-md-docmeta';
  const parts = [
    `${stats.words.toLocaleString()} words`,
    `${stats.minutes} min read`,
    `${stats.headingCount} ${stats.headingCount === 1 ? 'section' : 'sections'}`,
  ];
  if (stats.diagramCount > 0) {
    parts.push(`${stats.diagramCount} ${stats.diagramCount === 1 ? 'diagram' : 'diagrams'}`);
  }
  metaBar.textContent = parts.join('  ·  ');

  const article = document.createElement('article');
  article.className = 'dp-md-body';
  article.innerHTML = sanitizedHtml;
  enhanceDocumentHtml(article);

  // Event delegation for code copy, diagram source toggle, SVG copy, and safe external links
  article.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const copyBtn = target.closest<HTMLButtonElement>('button[data-copy-code]');
    if (copyBtn) {
      const codeEl = copyBtn.closest('.dp-code-wrap')?.querySelector('code');
      const codeText = codeEl?.textContent ?? '';
      void navigator.clipboard.writeText(codeText).then(() => flashButton(copyBtn, 'Copied'));
      return;
    }

    const toggleDiagBtn = target.closest<HTMLButtonElement>('button[data-toggle-diagram]');
    if (toggleDiagBtn) {
      const card = toggleDiagBtn.closest('.dp-diagram-card');
      const stage = card?.querySelector('.dp-mermaid-stage');
      const rawPre = card?.querySelector('.dp-mermaid-raw');
      const showingSource = rawPre ? !rawPre.classList.contains('dp-hidden') : false;
      stage?.classList.toggle('dp-hidden', !showingSource);
      rawPre?.classList.toggle('dp-hidden', showingSource);
      toggleDiagBtn.textContent = showingSource ? 'Source' : 'Diagram';
      return;
    }

    const copySvgBtn = target.closest<HTMLButtonElement>('button[data-copy-svg]');
    if (copySvgBtn) {
      const svgEl = copySvgBtn.closest('.dp-diagram-card')?.querySelector('svg');
      if (svgEl) {
        void navigator.clipboard.writeText(svgEl.outerHTML).then(() =>
          flashButton(copySvgBtn, 'SVG Copied')
        );
      }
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

  paperSheet.append(metaBar, article);
  mainPane.appendChild(paperSheet);
  layout.append(sidebar, mainPane);
  container.appendChild(layout);

  mainPane.scrollTop = prevScroll;

  // Render Mermaid diagrams offline using pure SVG labels (htmlLabels: false)
  // so strict DOMPurify never strips diagram text inside <foreignObject>.
  const renderMermaidDiagrams = async () => {
    if (mermaidSources.size === 0) return;
    const useDarkMermaid = !paperMode && isDarkTheme();
    const themeKey = useDarkMermaid ? 'dark' : 'default';
    if (mermaidInitializedKey !== themeKey) {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: themeKey,
        flowchart: { htmlLabels: false, curve: 'basis' },
        sequence: { useMaxWidth: true },
        gantt: { useMaxWidth: true },
      });
      mermaidInitializedKey = themeKey;
    }

    for (const [id, source] of mermaidSources.entries()) {
      const stage = article.querySelector<HTMLElement>(`[data-stage-id="${CSS.escape(id)}"]`);
      if (!stage) continue;
      try {
        const renderId = `${id}-${themeKey}-${Math.floor(Math.random() * 10000)}`;
        const { svg } = await mermaid.render(renderId, source);
        stage.innerHTML = DOMPurify.sanitize(svg, {
          USE_PROFILES: { svg: true, svgFilters: true, html: true },
          ADD_TAGS: ['foreignObject'],
          ADD_ATTR: ['dominant-baseline', 'text-anchor', 'marker-end', 'marker-start'],
          FORBID_TAGS: ['script', 'iframe', 'object', 'embed'],
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        stage.innerHTML = `<pre class="dp-inline-error">Mermaid diagram error: ${escapeHtml(message)}</pre>`;
      }
    }
  };

  // Toolbar controls: Outline, Paper/Theme toggle, Zoom, Print
  let zoom = 100;
  controls.innerHTML = '';

  const tocBtn = document.createElement('button');
  tocBtn.type = 'button';
  tocBtn.className = 'dp-btn';
  tocBtn.textContent = tocOpen ? 'Hide Outline' : 'Outline';
  tocBtn.addEventListener('click', () => {
    tocOpen = !tocOpen;
    container.dataset.dpTocOpen = String(tocOpen);
    sidebar.classList.toggle('dp-hidden', !tocOpen);
    tocBtn.textContent = tocOpen ? 'Hide Outline' : 'Outline';
  });

  const paperBtn = document.createElement('button');
  paperBtn.type = 'button';
  paperBtn.className = paperMode ? 'dp-btn dp-btn-active' : 'dp-btn';
  paperBtn.textContent = 'Paper';
  paperBtn.title = 'Toggle crisp Word-style white paper page';
  paperBtn.addEventListener('click', () => {
    paperMode = !paperMode;
    container.dataset.dpPaperMode = String(paperMode);
    layout.classList.toggle('dp-md-paper-mode', paperMode);
    paperBtn.classList.toggle('dp-btn-active', paperMode);
    void renderMermaidDiagrams();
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

  const printBtn = document.createElement('button');
  printBtn.type = 'button';
  printBtn.className = 'dp-btn';
  printBtn.textContent = 'Print';
  printBtn.addEventListener('click', () => window.print());

  controls.append(tocBtn, paperBtn, zoomOutBtn, zoomReadout, zoomInBtn, printBtn);

  await renderMermaidDiagrams();

  return () => {
    // No global listeners registered.
  };
}

function flashButton(btn: HTMLButtonElement, tempText: string): void {
  const prev = btn.textContent ?? '';
  btn.textContent = tempText;
  setTimeout(() => {
    btn.textContent = prev;
  }, 1400);
}
