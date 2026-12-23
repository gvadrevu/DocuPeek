import iconUrl from '../../docupeek-vscode/assets/icon.png';

const FORMATS = [
  {
    format: 'Markdown',
    ext: '.md, .markdown',
    stack: 'markdown-it · highlight.js · mermaid 13 · katex · DOMPurify',
    notes: 'Word-style paper view, inline split editor with Save/Ctrl+S, callouts, task lists, collapsible outline, diagrams, math, print.',
  },
  {
    format: 'PDF',
    ext: '.pdf',
    stack: 'pdfjs-dist (local worker)',
    notes: 'IntersectionObserver lazy page & thumbnail rendering, render cancellation, selectable text layer, zoom/fit, on-demand Ctrl/Cmd+F search, >5 MB URI streaming.',
  },
  {
    format: 'Excel / CSV',
    ext: '.xlsx, .xls, .csv',
    stack: 'xlsx (SheetJS)',
    notes: 'Editable formula bar & double-click cell editing, Save/Ctrl+S write-back, sheet tabs, sticky headers, sorting, filtering, virtual scrolling, CSV export.',
  },
  {
    format: 'Word',
    ext: '.docx',
    stack: 'docx-preview · DOMPurify',
    notes: 'Styled paper pages preserving tables, images, headers/footers, zoom, print, HTML export.',
  },
  {
    format: 'PowerPoint',
    ext: '.pptx',
    stack: 'jszip + XML DOMParser',
    notes: 'Theme colors, luminance tints, layout/master backgrounds, gradients, borders, shapes, rotation, bullets/lists, speaker notes, fullscreen present mode.',
  },
];

const ARTIFACTS = [
  { name: 'docupeek-vscode/assets/icon.png', role: 'Extension icon (256×256 PNG)', size: '57.1 KB' },
  { name: 'dist/extension.js', role: 'Node 20 CJS host bundle', size: '8.8 KB' },
  { name: 'dist/webview/main.js', role: 'Offline browser webview bundle', size: '4.96 MB' },
  { name: 'dist/webview/styles.css', role: 'Theme-aware webview styles', size: '17.2 KB' },
  { name: 'dist/pdf.worker.min.mjs', role: 'Bundled PDF.js worker', size: '1.31 MB' },
  { name: 'docupeek-1.0.1.vsix', role: 'Packaged extension (75 files)', size: '2.96 MB' },
];

export function ArchitectureView() {
  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-slate-950">
      <div className="max-w-5xl mx-auto px-6 py-10 space-y-10">
        <section className="flex items-center gap-5 pb-8 border-b border-slate-200 dark:border-slate-800">
          <img
            src={iconUrl}
            alt="DocuPeek extension icon"
            className="w-16 h-16 shrink-0"
          />
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              DocuPeek — Universal Document Viewer
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Gopal Vadrevu (gvadrevu)
              <span aria-hidden="true" className="mx-2">·</span>
              MIT License
              <span aria-hidden="true" className="mx-2">·</span>
              <a
                href="https://github.com/gvadrevu/DocuPeek"
                target="_blank"
                rel="noreferrer"
                className="text-sky-600 dark:text-sky-400 hover:underline"
              >
                github.com/gvadrevu/DocuPeek
              </a>
            </p>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Offline Format Renderers
          </h2>
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Format</th>
                  <th className="py-2.5 px-4 font-medium">Extensions</th>
                  <th className="py-2.5 px-4 font-medium">Stack</th>
                  <th className="py-2.5 px-4 font-medium">Key Features</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {FORMATS.map((row) => (
                  <tr key={row.format} className="align-top">
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {row.format}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {row.ext}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {row.stack}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 leading-relaxed">
                      {row.notes}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Verified Packaging Artifacts
          </h2>
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Path</th>
                  <th className="py-2.5 px-4 font-medium">Role</th>
                  <th className="py-2.5 px-4 font-medium text-right">Size</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {ARTIFACTS.map((item) => (
                  <tr key={item.name}>
                    <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100">
                      {item.name}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                      {item.role}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      {item.size}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
