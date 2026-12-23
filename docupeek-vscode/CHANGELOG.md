# Changelog

All notable changes to **DocuPeek** will be documented in this file.

## [1.0.1] — 2026-12-23
### Added
- Inline split Markdown editor with live debounced preview, `Save *` button, and `Ctrl/Cmd+S` write-back.
- Inline Excel/CSV editing with editable formula bar, double-click cell editing, and `Save *` / `Ctrl/Cmd+S`.
- Word-style Markdown paper view with callouts, task lists, document stats, print mode, and Mermaid 13 diagrams.

### Improved
- Lazy PDF page and thumbnail rendering via `IntersectionObserver`, render cancellation, and on-demand search.
- Richer PowerPoint parsing with theme colors, luminance tints, master/layout backgrounds, gradients, borders, shapes, rotation, and lists.
- Toast notifications for save success/failure feedback in the webview.

## [1.0.0] — 2026-12-21
### Added
- Initial open-source release by **Gopal Vadrevu** (`gvadrevu`).
- Offline renderers for Markdown (`.md`, `.markdown`), PDF (`.pdf`), Excel/CSV (`.xlsx`, `.xls`, `.csv`), Word (`.docx`), and PowerPoint (`.pptx`).
- Custom editor registration with single-click Explorer preview tab support and live Markdown edit sync.
- Custom 256×256 extension icon and dark gallery banner for VS Code Marketplace & Open VSX (Antigravity).
- Remote workspace compatibility (`vscode.workspace.fs`), nonce-based CSP, `DOMPurify` sanitization, and theme-aware CSS variables.
