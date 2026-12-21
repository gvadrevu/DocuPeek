const RENDERERS = [
  {
    format: 'Markdown',
    extensions: '.md, .markdown',
    provider: 'MarkdownProvider (CustomTextEditorProvider)',
    library: 'markdown-it · highlight.js · mermaid · katex · DOMPurify',
    features:
      'Live edit sync, collapsible TOC sidebar, syntax-highlighted copyable code blocks, Mermaid diagrams, KaTeX math, relative image resolution.',
  },
  {
    format: 'PDF',
    extensions: '.pdf',
    provider: 'DocuPeekProvider (CustomReadonlyEditorProvider)',
    library: 'pdfjs-dist (local worker)',
    features:
      'Canvas + selectable TextLayer, thumbnail sidebar, zoom (- / + / Fit Width / Fit Page), Ctrl/Cmd+F search, URI streaming for files > 5 MB.',
  },
  {
    format: 'Excel / CSV',
    extensions: '.xlsx, .xls, .csv',
    provider: 'DocuPeekProvider (CustomReadonlyEditorProvider)',
    library: 'xlsx (SheetJS)',
    features:
      'Multi-sheet tabs, sticky headers & row numbers, sortable columns, live row filter, formula/value inspection bar, virtualized scrolling, CSV export.',
  },
  {
    format: 'Word',
    extensions: '.docx',
    provider: 'DocuPeekProvider (CustomReadonlyEditorProvider)',
    library: 'docx-preview · DOMPurify',
    features:
      'Styled paper-page layout preserving tables, images, headers/footers, and page breaks, zoom controls, print, and standalone HTML export.',
  },
  {
    format: 'PowerPoint',
    extensions: '.pptx',
    provider: 'DocuPeekProvider (CustomReadonlyEditorProvider)',
    library: 'jszip + XML DOMParser',
    features:
      'Slide stage with positioned shapes, text runs, tables, embedded images, thumbnail strip, arrow-key navigation, speaker notes drawer, and fullscreen present mode.',
  },
];

const BUILD_ARTIFACTS = [
  { path: 'dist/extension.js', target: 'Node 20 CJS', size: '8.1 KB' },
  { path: 'dist/webview/main.js', target: 'Browser IIFE', size: '5.4 MB' },
  { path: 'dist/webview/styles.css', target: 'Webview CSS', size: '12.2 KB' },
  { path: 'dist/pdf.worker.min.mjs', target: 'PDF.js Worker', size: '1.3 MB' },
  { path: 'dist/webview/katex/*', target: 'KaTeX CSS + 60 fonts', size: '1.1 MB' },
  { path: 'docupeek-1.0.0.vsix', target: 'Packaged Extension (74 files)', size: '2.82 MB' },
];

const SECURITY_CONTROLS = [
  {
    title: 'Nonce-based Content Security Policy',
    detail:
      'Every webview panel generates a fresh cryptographic 16-byte nonce. script-src prohibits unsafe-inline and unsafe-eval.',
  },
  {
    title: 'Restricted Local Resource Roots',
    detail:
      'localResourceRoots is locked strictly to the extension dist/ folder and the active document parent directory.',
  },
  {
    title: 'HTML Sanitization via DOMPurify',
    detail:
      'All rendered Markdown, Mermaid SVG diagrams, and DOCX DOM output pass through DOMPurify before insertion.',
  },
  {
    title: 'Safe External Link Validation',
    detail:
      'Links are intercepted and checked to allow only http:, https:, and mailto: schemes before calling vscode.env.openExternal.',
  },
  {
    title: 'Remote Workspace Compatibility',
    detail:
      'Zero direct Node fs reads; all file IO goes through vscode.workspace.fs for SSH, WSL, and Codespaces support.',
  },
  {
    title: 'Ready Handshake Protocol',
    detail:
      'The webview sends { type: "ready" } after mounting before the host transmits file data, eliminating race conditions.',
  },
];

export function ArchitectureView() {
  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-slate-950">
      <div className="max-w-5xl mx-auto px-6 py-10 space-y-12">
        <section className="space-y-3">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Extension Architecture
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
            DocuPeek separates the lightweight Node.js extension host from an isolated,
            offline browser webview bundle compiled with esbuild. Both communicate over
            a typed message protocol with an explicit readiness handshake.
          </p>
        </section>

        {/* Host <-> Webview Flow */}
        <section className="border border-slate-200 dark:border-slate-800 rounded-lg p-6 bg-slate-50/70 dark:bg-slate-900/40">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
            Host and Webview Handshake
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-1.5">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Extension Host (Node)
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Registers custom editors with retainContextWhenHidden, reads bytes via
                vscode.workspace.fs, watches files for changes, and enforces CSP.
              </p>
            </div>
            <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-1.5">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Typed Message Bus
              </div>
              <p className="font-mono text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                1. webview → ready
                <br />
                2. host → load (base64 | fileUri | text)
                <br />
                3. webview → openExternal | openRaw | saveExport
              </p>
            </div>
            <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-1.5">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Webview (Offline Browser)
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Matches Light, Dark, and High Contrast VS Code themes using --vscode-*
                variables and dispatches rendering across five modular engines.
              </p>
            </div>
          </div>
        </section>

        {/* Format Renderers Table */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Offline Format Renderers
          </h2>
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Format</th>
                  <th className="py-2.5 px-4 font-medium">Extensions</th>
                  <th className="py-2.5 px-4 font-medium">Offline Stack</th>
                  <th className="py-2.5 px-4 font-medium">Capabilities</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {RENDERERS.map((r) => (
                  <tr
                    key={r.format}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 align-top"
                  >
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {r.format}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {r.extensions}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {r.library}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 leading-relaxed">
                      {r.features}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Security Grid */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Security & Reliability Controls
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6 border-t border-slate-200 dark:border-slate-800 pt-6">
            {SECURITY_CONTROLS.map((item) => (
              <div key={item.title} className="space-y-1.5">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Verified Build Artifacts */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Verified Build Output
          </h2>
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Artifact</th>
                  <th className="py-2.5 px-4 font-medium">Target</th>
                  <th className="py-2.5 px-4 font-medium text-right">Size</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {BUILD_ARTIFACTS.map((row) => (
                  <tr key={row.path}>
                    <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-slate-100">
                      {row.path}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">
                      {row.target}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-700 dark:text-slate-300">
                      {row.size}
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
