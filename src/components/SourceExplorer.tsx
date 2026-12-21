import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Search } from 'lucide-react';
import { extensionFiles, formatBytes, type ExtensionFile } from '../data/extensionFiles';

export function SourceExplorer() {
  const [selectedPath, setSelectedPath] = useState<string>(
    extensionFiles.find((f) => f.path === 'src/extension.ts')?.path ??
      extensionFiles[0]?.path ??
      ''
  );
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return extensionFiles;
    return extensionFiles.filter(
      (f) => f.path.toLowerCase().includes(q) || f.name.toLowerCase().includes(q)
    );
  }, [query]);

  const grouped = useMemo(() => {
    const map = new Map<string, ExtensionFile[]>();
    for (const file of filtered) {
      const list = map.get(file.folder) ?? [];
      list.push(file);
      map.set(file.folder, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const activeFile =
    extensionFiles.find((f) => f.path === selectedPath) ?? filtered[0] ?? null;

  const lines = useMemo(
    () => (activeFile ? activeFile.content.split('\n') : []),
    [activeFile]
  );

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
      {/* Sidebar File Tree */}
      <aside className="w-[268px] shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter files..."
              aria-label="Filter extension files"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            <span>docupeek-vscode/</span>
            <span>{filtered.length} files</span>
          </div>
        </div>

        <nav
          className="flex-1 overflow-y-auto p-2 space-y-3"
          aria-label="Extension project files"
        >
          {grouped.length === 0 ? (
            <p className="px-2 py-4 text-xs text-slate-500 dark:text-slate-400">
              No files match &ldquo;{query}&rdquo;.
            </p>
          ) : (
            grouped.map(([folder, files]) => (
              <div key={folder}>
                <div className="px-2 pb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {folder === 'root' ? 'Project Root' : folder}
                </div>
                <div className="space-y-0.5">
                  {files.map((file) => {
                    const isActive = activeFile?.path === file.path;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedPath(file.path)}
                        className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-xs transition-colors whitespace-nowrap ${
                          isActive
                            ? 'bg-sky-600/10 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300 font-medium'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-70" />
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

      {/* Main Code Pane */}
      <section className="flex-1 min-w-0 flex flex-col bg-white dark:bg-slate-950">
        {activeFile ? (
          <>
            <div className="flex items-center justify-between gap-4 px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shrink-0">
              <div className="flex items-center gap-2 min-w-0 text-xs">
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                  docupeek-vscode/{activeFile.path}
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

            <div className="flex-1 overflow-auto">
              <table className="w-full border-collapse font-mono text-[12.5px] leading-6">
                <tbody>
                  {lines.map((line, i) => (
                    <tr
                      key={i}
                      className="hover:bg-slate-50 dark:hover:bg-slate-900/50"
                    >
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
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
            Select a file from the left tree to inspect its source code.
          </div>
        )}
      </section>
    </div>
  );
}
