# DocuPeek — Universal Document Viewer

Preview **Markdown (`.md`, `.markdown`)**, **PDF (`.pdf`)**, **Excel / CSV (`.xlsx`, `.xls`, `.csv`)**, **Word (`.docx`)**, and **PowerPoint (`.pptx`)** files in a rich, interactive, **100% offline** tab inside VS Code and Antigravity.

## Features

- **Markdown:** `markdown-it` + `highlight.js` + `mermaid` diagrams + `katex` math + collapsible TOC sidebar + copy-code buttons + `DOMPurify` sanitization + debounced live edit sync.
- **PDF:** `pdfjs-dist` with locally bundled worker, canvas + selectable text layer, page navigation, thumbnail sidebar, zoom (`-`, `+`, Fit Width, Fit Page), in-document search (`Ctrl/Cmd+F`), and URI streaming for PDFs >5 MB.
- **Excel / CSV:** SheetJS (`xlsx`) with multi-sheet tabs, sticky headers & row numbers, sortable columns, live search/filter bar, cell formula/value inspection bar, virtualized scrolling, and CSV export.
- **Word (`.docx`):** `docx-preview` paper-page layout preserving tables, images, headers/footers, and page breaks, zoom controls, print, and HTML export.
- **PowerPoint (`.pptx`):** `jszip` + XML slide parser with thumbnail strip, Previous/Next controls, arrow-key navigation (`←`/`→`), slide counter, speaker notes drawer, and fullscreen presentation mode.

## Local Development & Debugging (F5)

```bash
cd docupeek-vscode
npm install
npm run typecheck
npm run build
```

Open `docupeek-vscode/` in VS Code and press **`F5`** to launch the Extension Development Host.

## Watch Mode & Packaging (.vsix)

```bash
npm run watch    # Rebuild host and webview bundles automatically
npm run package  # Typecheck, build, and output docupeek-1.0.0.vsix
```

Install the generated `.vsix` in VS Code or Antigravity via **Extensions → `...` → Install from VSIX...** or:

```bash
code --install-extension docupeek-1.0.0.vsix
```

## Security & Compatibility

- Uses `vscode.workspace.fs` everywhere (local, SSH, WSL, Codespaces).
- Nonce-based Content Security Policy with restricted `localResourceRoots`.
- Explicit `ready` handshake before transmitting file payloads.
- Validates external links (`http:`, `https:`, `mailto:`) before calling `vscode.env.openExternal`.
- Matches Light, Dark, and High Contrast VS Code themes via `--vscode-*` CSS variables.
