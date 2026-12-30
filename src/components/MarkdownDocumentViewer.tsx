import { useEffect, useMemo, useRef, useState } from 'react';
import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js';
import DOMPurify from 'dompurify';
import katex from 'katex';
import mermaid from 'mermaid';
import { Download, ListTree, Minus, PencilLine, Plus, Printer, SunMoon } from 'lucide-react';

interface TocItem {
  id: string;
  level: number;
  text: string;
}

interface MarkdownDocumentViewerProps {
  content: string;
  fileName: string;
}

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

function renderMathExpressions(markdown: string): string {
  const codeSegments: string[] = [];
  const shielded = markdown.replace(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g, (match) => {
    const idx = codeSegments.push(match) - 1;
    return `@@WB_CODE_${idx}@@`;
  });

  const withDisplayMath = shielded.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => {
    try {
      return `\n<div class="wb-katex-display">${katex.renderToString(expr.trim(), {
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

  return withInlineMath.replace(/@@WB_CODE_(\d+)@@/g, (_m, i: string) => codeSegments[Number(i)]);
}

function enhanceDocumentDom(root: HTMLElement): void {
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
        checkbox.className = 'wb-task-checkbox';
        li.classList.add('wb-task-item');
        if (checked) li.classList.add('wb-task-done');
        if (first.nodeType === Node.ELEMENT_NODE && (first as Element).tagName === 'P') {
          first.insertBefore(checkbox, first.firstChild);
        } else {
          li.insertBefore(checkbox, li.firstChild);
        }
      }
    }
  });

  const calloutLabels: Record<string, string> = {
    NOTE: 'Note',
    TIP: 'Tip',
    IMPORTANT: 'Important',
    WARNING: 'Warning',
    CAUTION: 'Caution',
  };

  root.querySelectorAll('blockquote').forEach((bq) => {
    const firstP = bq.querySelector(':scope > p');
    if (!firstP) return;
    const match = (firstP.innerHTML ?? '').match(
      /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br\s*\/?>|\n)?/i
    );
    if (!match) return;
    const kind = match[1].toUpperCase();
    firstP.innerHTML = firstP.innerHTML.slice(match[0].length);
    bq.classList.add(`wb-callout-${kind.toLowerCase()}`);
    const title = document.createElement('div');
    title.className = 'wb-callout-title';
    title.textContent = calloutLabels[kind] ?? kind;
    bq.insertBefore(title, bq.firstChild);
  });
}

function flashButton(btn: HTMLButtonElement, temp: string): void {
  const prev = btn.textContent ?? '';
  btn.textContent = temp;
  setTimeout(() => {
    btn.textContent = prev;
  }, 1300);
}

export function MarkdownDocumentViewer({ content, fileName }: MarkdownDocumentViewerProps) {
  const [paperMode, setPaperMode] = useState(true);
  const [showOutline, setShowOutline] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState(content);
  const [debouncedDraft, setDebouncedDraft] = useState(content);
  const [zoom, setZoom] = useState(100);
  const articleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraft(content);
    setDebouncedDraft(content);
  }, [content, fileName]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedDraft(draft), 180);
    return () => window.clearTimeout(timer);
  }, [draft]);

  const activeContent = editMode ? debouncedDraft : draft;
  const isDirty = draft !== content;

  const handleDownloadMd = () => {
    const blob = new Blob([draft], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.endsWith('.md') || fileName.endsWith('.markdown') ? fileName : `${fileName}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportHtml = () => {
    const root = articleRef.current;
    if (!root) return;
    const clone = root.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.wb-mini-btn, .wb-diagram-raw, .wb-no-print').forEach((n) => n.remove());
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><title>${escapeHtml(fileName)}</title><style>body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:820px;margin:32px auto;padding:0 24px;line-height:1.7;color:#1e293b}h1,h2{border-bottom:1px solid #e2e8f0;padding-bottom:.25em}table{border-collapse:collapse;width:100%}th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:left}th{background:#f1f5f9}blockquote{margin:1em 0;padding:10px 14px;border:1px solid #e2e8f0;border-left:4px solid #64748b;background:#f8fafc;border-radius:6px}.wb-code-wrap{border:1px solid #cbd5e1;border-radius:6px;overflow:hidden;background:#f8fafc}.wb-code-header{padding:5px 12px;background:#e2e8f0;font-size:11px;font-weight:600}.wb-code-wrap pre{margin:0;padding:12px;overflow-x:auto}.wb-diagram-card{border:1px solid #cbd5e1;border-radius:6px;overflow:hidden;margin:1.2em 0}.wb-diagram-header{padding:6px 12px;background:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:600}.wb-diagram-stage{padding:16px;display:flex;justify-content:center}.wb-diagram-stage svg{max-width:100%;height:auto}</style></head><body>${clone.innerHTML}</body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName.replace(/\.[^.]+$/, '') || 'document'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const parsed = useMemo(() => {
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
        return `<div class="wb-code-wrap"><div class="wb-code-header"><span>${label}</span><button type="button" class="wb-mini-btn" data-copy-code="true">Copy</button></div><pre class="hljs"><code>${highlighted}</code></pre></div>`;
      },
    });

    const defaultFence = md.renderer.rules.fence?.bind(md.renderer.rules);
    md.renderer.rules.fence = (tokens, idx, options, env, self) => {
      const token = tokens[idx];
      const info = token.info.trim().split(/\s+/)[0].toLowerCase();
      if (info === 'mermaid') {
        const id = `wb-mermaid-${++mermaidCounter}`;
        mermaidSources.set(id, token.content.trim());
        return `<figure class="wb-diagram-card" data-mermaid-id="${id}">
          <figcaption class="wb-diagram-header">
            <span style="font-weight:600">Mermaid Diagram</span>
            <div style="display:flex;gap:6px" class="wb-no-print">
              <button type="button" class="wb-mini-btn" data-toggle-diagram="true">Source</button>
              <button type="button" class="wb-mini-btn" data-copy-svg="true">Copy SVG</button>
            </div>
          </figcaption>
          <div class="wb-diagram-stage" data-stage-id="${id}">Rendering diagram…</div>
          <pre class="wb-diagram-raw" style="display:none"><code>${escapeHtml(token.content.trim())}</code></pre>
        </figure>`;
      }
      if (options.highlight) {
        return options.highlight(token.content, info, '') || '';
      }
      return defaultFence ? defaultFence(tokens, idx, options, env, self) : '';
    };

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

    const html = DOMPurify.sanitize(md.render(renderMathExpressions(activeContent)), {
      ADD_ATTR: [
        'data-mermaid-id',
        'data-stage-id',
        'data-copy-code',
        'data-toggle-diagram',
        'data-copy-svg',
        'target',
        'rel',
        'style',
      ],
      ALLOW_DATA_ATTR: true,
    });

    const plain = activeContent
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#>*_`[\]()-]/g, ' ')
      .trim();
    const words = plain ? plain.split(/\s+/).length : 0;
    const minutes = Math.max(1, Math.ceil(words / 220));

    return { html, toc, mermaidSources, words, minutes };
  }, [activeContent]);

  useEffect(() => {
    const root = articleRef.current;
    if (!root) return;
    root.innerHTML = parsed.html;
    enhanceDocumentDom(root);

    let cancelled = false;
    const renderDiagrams = async () => {
      if (parsed.mermaidSources.size === 0) return;
      const theme = paperMode ? 'default' : 'dark';
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme,
        flowchart: { curve: 'basis' },
        sequence: { useMaxWidth: true },
        gantt: { useMaxWidth: true },
      });

      for (const [id, src] of parsed.mermaidSources.entries()) {
        if (cancelled) return;
        const stage = root.querySelector<HTMLElement>(`[data-stage-id="${CSS.escape(id)}"]`);
        if (!stage) continue;
        try {
          const uniqueId = `${id}-${theme}-${Math.floor(Math.random() * 100000)}`;
          const { svg } = await mermaid.render(uniqueId, src);
          if (cancelled) return;
          stage.innerHTML = DOMPurify.sanitize(svg, {
            USE_PROFILES: { svg: true, svgFilters: true, html: true },
            ADD_TAGS: ['foreignObject'],
            ADD_ATTR: ['dominant-baseline', 'text-anchor', 'marker-end', 'marker-start'],
            FORBID_TAGS: ['script', 'iframe', 'object', 'embed'],
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          stage.innerHTML = `<pre style="color:#dc2626;font-size:12px;margin:0">Mermaid diagram error: ${escapeHtml(msg)}</pre>`;
        }
      }
    };

    void renderDiagrams();

    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const copyBtn = target.closest<HTMLButtonElement>('button[data-copy-code]');
      if (copyBtn) {
        const code = copyBtn.closest('.wb-code-wrap')?.querySelector('code')?.textContent ?? '';
        void navigator.clipboard.writeText(code).then(() => flashButton(copyBtn, 'Copied'));
        return;
      }

      const toggleDiagBtn = target.closest<HTMLButtonElement>('button[data-toggle-diagram]');
      if (toggleDiagBtn) {
        const card = toggleDiagBtn.closest('.wb-diagram-card');
        const stage = card?.querySelector<HTMLElement>('.wb-diagram-stage');
        const raw = card?.querySelector<HTMLElement>('.wb-diagram-raw');
        const showingSource = raw ? raw.style.display !== 'none' : false;
        if (stage) stage.style.display = showingSource ? 'flex' : 'none';
        if (raw) raw.style.display = showingSource ? 'none' : 'block';
        toggleDiagBtn.textContent = showingSource ? 'Source' : 'Diagram';
        return;
      }

      const copySvgBtn = target.closest<HTMLButtonElement>('button[data-copy-svg]');
      if (copySvgBtn) {
        const svg = copySvgBtn.closest('.wb-diagram-card')?.querySelector('svg');
        if (svg) {
          void navigator.clipboard.writeText(svg.outerHTML).then(() =>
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
          const el = root.querySelector<HTMLElement>(`#${CSS.escape(href.slice(1))}`);
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (/^https?:/i.test(href)) {
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
        }
      }
    };

    root.addEventListener('click', handleClick);
    return () => {
      cancelled = true;
      root.removeEventListener('click', handleClick);
    };
  }, [parsed, paperMode]);

  const scrollToHeading = (id: string) => {
    const el = articleRef.current?.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Document Controls Sub-bar */}
      <div className="wb-no-print flex items-center justify-between gap-4 px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 text-xs shrink-0">
        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap overflow-hidden">
          <span className="truncate">{parsed.words.toLocaleString()} words</span>
          <span aria-hidden="true">·</span>
          <span>{parsed.minutes} min read</span>
          <span aria-hidden="true">·</span>
          <span>{parsed.toc.length} sections</span>
          {parsed.mermaidSources.size > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {parsed.mermaidSources.size}{' '}
                {parsed.mermaidSources.size === 1 ? 'diagram' : 'diagrams'}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              const next = !editMode;
              setEditMode(next);
              if (next) setShowOutline(false);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border transition-colors whitespace-nowrap cursor-pointer ${
              editMode
                ? 'border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800'
            }`}
          >
            <PencilLine className="w-3.5 h-3.5" />
            {editMode ? 'Done Editing' : 'Edit'}
          </button>

          {isDirty && (
            <button
              type="button"
              onClick={handleDownloadMd}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-sky-600 bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Save .md *
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowOutline((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border transition-colors whitespace-nowrap cursor-pointer ${
              showOutline
                ? 'border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800'
            }`}
          >
            <ListTree className="w-3.5 h-3.5" />
            Outline
          </button>

          <button
            type="button"
            onClick={() => setPaperMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border transition-colors whitespace-nowrap cursor-pointer ${
              paperMode
                ? 'border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800'
            }`}
          >
            <SunMoon className="w-3.5 h-3.5" />
            {paperMode ? 'Paper Page' : 'Dark Sheet'}
          </button>

          <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(70, z - 10))}
              aria-label="Zoom out"
              className="px-2 py-1 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="px-2 py-1 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
              {zoom}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(160, z + 10))}
              aria-label="Zoom in"
              className="px-2 py-1 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportHtml}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export HTML
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Body: Collapsible Outline + Paper Sheet */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {showOutline && (
          <aside
            aria-label="Document outline"
            className="wb-no-print w-56 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 overflow-y-auto py-3 px-2"
          >
            <div className="px-2 pb-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Document Outline
            </div>
            {parsed.toc.length === 0 ? (
              <p className="px-2 text-xs text-slate-500">No headings in this document.</p>
            ) : (
              <nav className="space-y-0.5">
                {parsed.toc.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToHeading(item.id)}
                    style={{ paddingLeft: `${8 + (item.level - 1) * 12}px` }}
                    className={`w-full text-left py-1 pr-2 rounded text-xs truncate transition-colors cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-800/70 ${
                      item.level === 1
                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                        : item.level === 2
                          ? 'text-slate-700 dark:text-slate-300'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.text}
                  </button>
                ))}
              </nav>
            )}
          </aside>
        )}

        {editMode && (
          <section
            aria-label="Markdown source editor"
            className="wb-no-print w-[46%] min-w-[280px] shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
          >
            <div className="flex items-center justify-between px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-[11px]">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Markdown Source
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {isDirty ? 'Unsaved changes' : 'Live preview'}
              </span>
            </div>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              spellCheck={false}
              aria-label="Edit Markdown source"
              className="flex-1 w-full resize-none border-0 outline-none p-4 font-mono text-[13px] leading-relaxed bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
            />
          </section>
        )}

        <div
          className={`flex-1 overflow-y-auto px-6 py-8 transition-colors ${
            paperMode ? 'bg-slate-200/80 dark:bg-slate-900' : 'bg-slate-950'
          }`}
        >
          <div
            className={`wb-print-sheet max-w-[820px] mx-auto rounded-lg transition-colors ${
              paperMode
                ? 'bg-white text-slate-800 shadow-[0_8px_28px_rgba(15,23,42,0.14),0_1px_3px_rgba(15,23,42,0.08)] px-12 py-12'
                : 'bg-slate-900/90 text-slate-200 border border-slate-800 px-12 py-12'
            }`}
            style={
              paperMode
                ? ({
                    '--wb-doc-border': '#e2e8f0',
                    '--wb-doc-surface': '#f8fafc',
                    '--wb-doc-muted': '#64748b',
                    '--wb-doc-link': '#0284c7',
                  } as React.CSSProperties)
                : ({
                    '--wb-doc-border': '#334155',
                    '--wb-doc-surface': '#1e293b',
                    '--wb-doc-muted': '#94a3b8',
                    '--wb-doc-link': '#38bdf8',
                  } as React.CSSProperties)
            }
          >
            <div className="mb-6 pb-3 border-b border-[var(--wb-doc-border)] text-xs text-[var(--wb-doc-muted)] flex items-center justify-between gap-4">
              <span className="font-mono truncate">{fileName}</span>
              <span>Formatted Document View</span>
            </div>
            <div
              ref={articleRef}
              className="wb-doc-body"
              style={{ fontSize: `${(zoom / 100) * 15}px` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
