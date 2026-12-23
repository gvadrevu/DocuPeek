import { useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, FileCode2, FileText, Search, Upload } from 'lucide-react';
import { formatBytes, repoFiles, type RepoFile } from '../data/repoFiles';
import { MarkdownDocumentViewer } from './MarkdownDocumentViewer';

const SAMPLE_MD_PATH = 'samples/DocuPeek-Architecture.md';

const SAMPLE_MARKDOWN = `# DocuPeek Architecture & Rendering Guide

DocuPeek formats Markdown files like a crisp, print-ready Word document—complete with headings, live **Mermaid diagrams**, **KaTeX math**, syntax-highlighted code, callouts, tables, and task checklists.

> [!TIP]
> Click **Open .md** in the sidebar to load any Markdown file from your computer and inspect it in this exact Word-style preview.

## Rendering Pipeline

Every document stays 100% offline inside the isolated VS Code webview:

\`\`\`mermaid
flowchart LR
  A[VS Code Explorer] --> B[DocuPeek Provider]
  B -->|workspace.fs| C{File Format}
  C -->|.md| D[Markdown Paper View]
  C -->|.pdf| E[PDF.js Text & Canvas]
  C -->|.xlsx / .csv| F[SheetJS Virtual Grid]
  C -->|.docx| G[docx-preview Pages]
  C -->|.pptx| H[JSZip Slide Stage]
  D --> I[Mermaid & KaTeX]
\`\`\`

## Host ↔ Webview Handshake

Before transmitting file contents, the webview sends an explicit readiness signal so messages never race during panel startup.

\`\`\`mermaid
sequenceDiagram
  participant User
  participant Host as Extension Host
  participant View as Secure Webview
  User->>Host: Single-click document
  Host->>View: Load HTML with nonce CSP
  View->>Host: postMessage({ type: "ready" })
  Host->>View: postMessage({ type: "load", data })
  View-->>User: Formatted interactive preview
\`\`\`

## Supported Elements

| Element | Engine | Interactive Features |
| :--- | :--- | :--- |
| Headings & Outline | \`markdown-it\` | Auto-slug IDs, smooth-scroll sidebar |
| Diagrams | \`mermaid\` (pure SVG) | Source toggle, Copy SVG, light/dark sync |
| Math Equations | \`katex\` | Display and inline offline rendering |
| Code Blocks | \`highlight.js\` | Language label, one-click Copy button |
| Alerts & Tasks | DOM Enhancer | Styled callouts and disabled checkboxes |

## Sample Math Formula

Estimated reading time $T$ for a document with $W$ words at $220$ words per minute:

$$T = \\max\\left(1,\\ \\left\\lceil \\frac{W}{220} \\right\\rceil\\right) \\text{ minutes}$$

## Sample Code Block

\`\`\`typescript
export async function renderPreview(filePath: string, content: string): Promise<void> {
  const isMarkdown = /\\.(md|markdown)$/i.test(filePath);
  if (isMarkdown) {
    console.log("Rendering beautified paper document:", filePath, content.length);
  }
}
\`\`\`

> [!NOTE]
> Use the **Source** button in the top bar anytime to switch between the formatted Word-style document and the raw line-numbered Markdown source.

## Release Checklist

- [x] Pure-SVG Mermaid diagrams (strict DOMPurify safe)
- [x] Word-style paper sheet with print layout
- [x] Collapsible Document Outline sidebar
- [x] Open local \`.md\` files for instant preview
- [ ] Push tag \`v1.0.1\` to publish via GitHub Actions
`;

function isMarkdownFile(filePath: string): boolean {
  return /\.(md|markdown)$/i.test(filePath);
}

const SAMPLE_FILE: RepoFile = {
  path: SAMPLE_MD_PATH,
  folder: 'samples',
  name: 'DocuPeek-Architecture.md',
  content: SAMPLE_MARKDOWN,
  lines: SAMPLE_MARKDOWN.split('\n').length,
  bytes: new TextEncoder().encode(SAMPLE_MARKDOWN).byteLength,
};

export function SourceExplorer() {
  const [uploadedFiles, setUploadedFiles] = useState<RepoFile[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>(SAMPLE_MD_PATH);
  const [viewMode, setViewMode] = useState<'document' | 'source'>('document');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allFiles = useMemo(
    () => [SAMPLE_FILE, ...uploadedFiles, ...repoFiles],
    [uploadedFiles]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allFiles;
    return allFiles.filter(
      (f) => f.path.toLowerCase().includes(q) || f.name.toLowerCase().includes(q)
    );
  }, [allFiles, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, RepoFile[]>();
    for (const file of filtered) {
      const list = map.get(file.folder) ?? [];
      list.push(file);
      map.set(file.folder, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const activeFile =
    allFiles.find((f) => f.path === selectedPath) ?? filtered[0] ?? null;

  const activeIsMarkdown = activeFile ? isMarkdownFile(activeFile.path) : false;
  const effectiveMode = activeIsMarkdown ? viewMode : 'source';

  const lines = useMemo(
    () => (activeFile ? activeFile.content.split('\n') : []),
    [activeFile]
  );

  const handleSelectFile = (path: string) => {
    setSelectedPath(path);
    setViewMode(isMarkdownFile(path) ? 'document' : 'source');
  };

  const handleUploadMd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const newPath = `local/${file.name}`;
    const entry: RepoFile = {
      path: newPath,
      folder: 'local',
      name: file.name,
      content: text,
      lines: text.split('\n').length,
      bytes: file.size,
    };
    setUploadedFiles((prev) => [entry, ...prev.filter((f) => f.path !== newPath)]);
    setSelectedPath(newPath);
    setViewMode('document');
    e.target.value = '';
  };

  const handleCopy = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden">
      <aside className="wb-no-print w-[276px] shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter files..."
              aria-label="Filter files"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.markdown,.txt"
            onChange={handleUploadMd}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Open Local .md
          </button>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span>gvadrevu/DocuPeek</span>
            <span>{filtered.length} files</span>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-2 space-y-3" aria-label="Repository files">
          {grouped.length === 0 ? (
            <p className="px-2 py-4 text-xs text-slate-500 dark:text-slate-400">
              No files match &ldquo;{query}&rdquo;.
            </p>
          ) : (
            grouped.map(([folder, files]) => (
              <div key={folder}>
                <div className="px-2 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {folder === 'samples'
                    ? 'Live Document Sample'
                    : folder === 'local'
                      ? 'Opened Files'
                      : folder === 'root'
                        ? 'Repository Root'
                        : folder}
                </div>
                <div className="space-y-0.5">
                  {files.map((file) => {
                    const isActive = activeFile?.path === file.path;
                    const Icon = isMarkdownFile(file.path) ? FileText : FileCode2;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => handleSelectFile(file.path)}
                        className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-xs transition-colors whitespace-nowrap cursor-pointer ${
                          isActive
                            ? 'bg-sky-600/10 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300 font-medium'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0 opacity-75" />
                        <span className="truncate">{file.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </nav>
      </aside>

      <section className="flex-1 min-w-0 flex flex-col bg-white dark:bg-slate-950">
        {activeFile ? (
          <>
            <div className="wb-no-print flex items-center justify-between gap-4 px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shrink-0">
              <div className="flex items-center gap-2 min-w-0 text-xs">
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {activeFile.path}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                  {activeFile.lines} lines
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                  {formatBytes(activeFile.bytes)}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeIsMarkdown && (
                  <div className="inline-flex items-center p-0.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setViewMode('document')}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                        effectiveMode === 'document'
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      Document
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('source')}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                        effectiveMode === 'source'
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      Source
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-sky-600 text-white hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
              </div>
            </div>

            {effectiveMode === 'document' ? (
              <MarkdownDocumentViewer
                content={activeFile.content}
                fileName={activeFile.name}
              />
            ) : (
              <div className="flex-1 overflow-auto">
                <table className="w-full border-collapse font-mono text-[12.5px] leading-6">
                  <tbody>
                    {lines.map((line, i) => (
                      <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                        <td className="w-12 select-none text-right pr-4 pl-3 text-slate-400 dark:text-slate-600 tabular-nums align-top">
                          {i + 1}
                        </td>
                        <td className="pr-6 whitespace-pre text-slate-800 dark:text-slate-200">
                          {line || ' '}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
            Select a file from the left tree to inspect its contents.
          </div>
        )}
      </section>
    </div>
  );
}
