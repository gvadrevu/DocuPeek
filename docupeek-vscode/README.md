<p align="center">
  <img src="https://raw.githubusercontent.com/gvadrevu/DocuPeek/main/docupeek-vscode/assets/icon.png" alt="DocuPeek Logo" width="96" height="96" />
</p>

# DocuPeek — Universal Document Viewer for VS Code & Antigravity

Preview **Markdown (`.md`)**, **PDF (`.pdf`)**, **Excel / Spreadsheets (`.xlsx`, `.xls`, `.csv`)**, **Word (`.docx`)**, and **PowerPoint (`.pptx`)** files directly inside your editor in a fast, interactive, theme-aware tab—no external apps or cloud uploads required.

![VS Code Version](https://img.shields.io/badge/VS%20Code-%5E1.90.0-007ACC?logo=visualstudiocode)
![Open VSX](https://img.shields.io/badge/Open%20VSX-Antigravity%20Ready-A60EE5)
![License](https://img.shields.io/badge/License-MIT-green.svg)

---

## What's New

- **Working Print in Production:** **Print** now opens a self-contained, print-ready document in your default browser (or launches your native PDF viewer for `.pdf` files), bypassing VS Code webview print restrictions. On remote/web workspaces, it saves a printable HTML file instead.
- **Offline Export Menu (`Export ▾`):** Export directly from every viewer—no cloud or external tools needed:
  - **Markdown:** Word (`.docx`), PDF (`.pdf`), HTML (`.html`), and Print / Save as PDF
  - **Word (`.docx`):** HTML (`.html`) and Print / Save as PDF
  - **Excel / CSV:** CSV (`.csv`), Excel (`.xlsx`), JSON (`.json`), and HTML (`.html`)
  - **PowerPoint (`.pptx`):** Slides Handout (`.html`) and Speaker Notes (`.md`)
  - **PDF (`.pdf`):** Plain Text (`.txt`)
- **Full history:** See the [Changelog](https://github.com/gvadrevu/DocuPeek/blob/main/docupeek-vscode/CHANGELOG.md).

---

## Supported Formats

| Format | Extensions | Key Capabilities |
| :--- | :--- | :--- |
| **Markdown** | `.md`, `.markdown` | Word-style paper view (or dark sheet), inline split editor with live preview & `Save`/`Ctrl+S`, callouts, task lists, Mermaid 13 diagrams, KaTeX math, Outline, browser **Print**, **Export** to Word (`.docx`), PDF (`.pdf`), & HTML |
| **PDF** | `.pdf` | Lazy `IntersectionObserver` page & thumbnail rendering, selectable text layer, zoom (`-` / `+` / Fit), on-demand `Ctrl/Cmd+F` search, >5 MB streaming, native **Print**, **Export** plain text (`.txt`) |
| **Spreadsheets** | `.xlsx`, `.xls`, `.csv` | Multi-sheet tabs, editable formula bar & double-click inline cell editing, `Save`/`Ctrl+S` write-back, sticky headers, sorting, filtering, virtual scrolling, **Print**, **Export** CSV / XLSX / JSON / HTML |
| **Word** | `.docx` | Faithful layout rendering with tables, images, headers/footers, and page breaks, zoom controls, browser **Print / Save as PDF**, **Export** standalone HTML |
| **PowerPoint** | `.pptx` | Theme colors & luminance tints, layout/master backgrounds, gradients, shapes, rotation, bullets/lists, thumbnails, keyboard navigation (`←` / `→`), speaker notes, present mode, **Print** handout, **Export** HTML & Notes (`.md`) |

---

## Highlights

- **100% Local & Offline:** All parsing and rendering happen inside the editor webview. Your documents never leave your machine.
- **Fast Lazy Loading:** Large PDFs render visible pages and thumbnails on demand via `IntersectionObserver`, cancelling stale renders when zooming.
- **Inline Editing:** Edit Markdown (split live preview) and Excel/CSV cells (double-click or formula bar) right inside DocuPeek and save back with **`Save *`** or **`Ctrl/Cmd+S`**.
- **Theme-Aware UI:** Automatically adapts to Dark, Light, and High Contrast editor themes (with a toggleable crisp white paper page for Markdown).
- **Live Reload:** Updates automatically when files change on disk (and live-syncs as you edit `.md` files).
- **Remote Workspace Ready:** Reads files via the editor's virtual filesystem API, so it works on local folders, SSH, WSL, and Codespaces.
- **Strict Security:** Nonce-based Content Security Policy, restricted local resource roots, and HTML sanitization (`DOMPurify`) protect against malicious documents.

---

## Usage

- **Single-Click Preview:** Click any `.pdf`, `.xlsx`, `.xls`, `.csv`, `.docx`, or `.pptx` file in the Explorer to open it directly in a rich preview tab.
- **Markdown Preview & Split Edit:** Right-click any `.md` file in the Explorer and select **Open in DocuPeek** (or **Open With... → DocuPeek Markdown Preview**). Click **Edit** in the toolbar to open the side-by-side editor and save with **Save \*** or `Ctrl/Cmd+S`.
- **Spreadsheet Inline Editing:** Click any cell to edit it in the formula bar, or double-click a cell to edit inline. Save changes back to the `.xlsx`, `.xls`, or `.csv` file with **Save \*** or `Ctrl/Cmd+S`.
- **Switch Back to Raw Source:** Click the **Raw** / **Edit Raw** button in the toolbar, or right-click → **Open With... → Text Editor**.
- **Keyboard Shortcuts:** Use `←` / `→` to navigate PowerPoint slides, `Ctrl/Cmd+F` to search inside PDFs, and `Ctrl/Cmd+S` to save inline edits.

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
