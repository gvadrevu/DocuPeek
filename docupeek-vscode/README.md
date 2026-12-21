<p align="center">
  <img src="https://raw.githubusercontent.com/gvadrevu/DocuPeek/main/docupeek-vscode/assets/icon.png" alt="DocuPeek Logo" width="96" height="96" />
</p>

# DocuPeek — Universal Document Viewer for VS Code & Antigravity

Preview **Markdown (`.md`)**, **PDF (`.pdf`)**, **Excel / Spreadsheets (`.xlsx`, `.xls`, `.csv`)**, **Word (`.docx`)**, and **PowerPoint (`.pptx`)** files directly inside your editor in a fast, interactive, theme-aware tab—no external apps or cloud uploads required.

![VS Code Version](https://img.shields.io/badge/VS%20Code-%5E1.90.0-007ACC?logo=visualstudiocode)
![Open VSX](https://img.shields.io/badge/Open%20VSX-Antigravity%20Ready-A60EE5)
![License](https://img.shields.io/badge/License-MIT-green.svg)

---

## Supported Formats

| Format | Extensions | Key Capabilities |
| :--- | :--- | :--- |
| **Markdown** | `.md`, `.markdown` | Formatted typography, syntax-highlighted code blocks with copy button, Mermaid diagrams, KaTeX math, live edit sync, collapsible Table of Contents |
| **PDF** | `.pdf` | Crisp canvas + selectable text layer, zoom (`-` / `+` / Fit), page navigation, thumbnail sidebar, in-document search, streaming support for large files |
| **Spreadsheets** | `.xlsx`, `.xls`, `.csv` | Multi-sheet tabs, sticky headers & row numbers, sortable columns, live search/filter bar, cell value inspection, CSV export |
| **Word** | `.docx` | Faithful layout rendering with tables, images, headers/footers, and page breaks inside a styled page stage, zoom controls |
| **PowerPoint** | `.pptx` | Slide stage with thumbnail strip, Previous/Next controls, keyboard navigation (`←` / `→`), speaker notes drawer, fullscreen presentation mode |

---

## Highlights

- **100% Local & Offline:** All parsing and rendering happen inside the editor webview. Your documents never leave your machine.
- **Theme-Aware UI:** Automatically adapts to Dark, Light, and High Contrast editor themes.
- **Live Reload:** Updates automatically when files change on disk (and live-syncs as you edit `.md` files).
- **Remote Workspace Ready:** Reads files via the editor's virtual filesystem API, so it works on local folders, SSH, WSL, and Codespaces.
- **Strict Security:** Nonce-based Content Security Policy, restricted local resource roots, and HTML sanitization (`DOMPurify`) protect against malicious documents.

---

## Usage

- **Single-Click Preview:** Click any `.pdf`, `.xlsx`, `.xls`, `.csv`, `.docx`, or `.pptx` file in the Explorer to open it directly in a rich preview tab.
- **Markdown Preview:** Right-click any `.md` file in the Explorer and select **Open in DocuPeek**, or choose **Open With... → DocuPeek Markdown Preview**.
- **Switch Back to Raw Source:** Click the **Raw** button in the toolbar, or right-click → **Open With... → Text Editor**.
- **Keyboard Shortcuts (PowerPoint):** Use `←` and `→` arrow keys to move between slides.

---

## Known Limitations & Troubleshooting

- **Very large `.pptx` or complex SmartArt/animations:** Pure client-side parsing covers text, tables, shapes, images, and speaker notes accurately; complex Office animations and SmartArt may render statically.
- **Password-protected files:** Encrypted PDFs and Office documents must be unlocked before previewing.
- **Blank preview after updating:** Reload the editor window (`Ctrl+Shift+P` / `Cmd+Shift+P` → `Developer: Reload Window`).

---

## Source & Contributing

DocuPeek is open source! Report bugs, request features, or contribute at [github.com/gvadrevu/DocuPeek](https://github.com/gvadrevu/DocuPeek).

## Author & License

Created by **Gopal Vadrevu** ([@gvadrevu](https://github.com/gvadrevu)).  
Released under the [MIT License](https://github.com/gvadrevu/DocuPeek/blob/main/LICENSE).
