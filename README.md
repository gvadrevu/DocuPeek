<p align="center">
  <img src="./docupeek-vscode/assets/icon.png" alt="DocuPeek Logo" width="96" height="96" />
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
- **Full history:** See [CHANGELOG.md](./docupeek-vscode/CHANGELOG.md).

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

## Installation

### From VS Code Marketplace
1. Open **VS Code** → Extensions (`Ctrl+Shift+X` / `Cmd+Shift+X`).
2. Search for **`DocuPeek`** (publisher: `gvadrevu`).
3. Click **Install**.

### From Open VSX (Antigravity, Cursor, Windsurf, VSCodium)
1. Open **Antigravity** → Extensions (`Ctrl+Shift+X` / `Cmd+Shift+X`).
2. Search for **`DocuPeek`** (publisher: `gvadrevu`).
3. Click **Install**.

### Manual Installation via `.vsix`
1. Download the latest `docupeek-x.y.z.vsix` from the [GitHub Releases](https://github.com/gvadrevu/DocuPeek/releases) page.
2. In VS Code or Antigravity, open the Extensions view, click **`...`** (top-right) → **Install from VSIX...**, and select the downloaded file.
3. Or install from the terminal:
   ```bash
   code --install-extension docupeek-x.y.z.vsix
   ```

---

## Usage

- **Single-Click Preview:** Click any `.pdf`, `.xlsx`, `.xls`, `.csv`, `.docx`, or `.pptx` file in the Explorer to open it directly in a rich preview tab.
- **Markdown Preview & Split Edit:** Right-click any `.md` file in the Explorer and select **Open in DocuPeek** (or **Open With... → DocuPeek Markdown Preview**). Click **Edit** in the toolbar to open the side-by-side editor and save with **Save \*** or `Ctrl/Cmd+S`.
- **Spreadsheet Inline Editing:** Click any cell to edit it in the formula bar, or double-click a cell to edit inline. Save changes back to the `.xlsx`, `.xls`, or `.csv` file with **Save \*** or `Ctrl/Cmd+S`.
- **Switch Back to Raw Source:** Click the **Raw** / **Edit Raw** button in the toolbar, or right-click → **Open With... → Text Editor**.
- **Keyboard Shortcuts:** Use `←` / `→` to navigate PowerPoint slides, `Ctrl/Cmd+F` to search inside PDFs, and `Ctrl/Cmd+S` to save inline edits.

---

## Local Development

### Prerequisites
- [Node.js](https://nodejs.org/) v20+
- VS Code (or Antigravity)

### Setup & Run
```bash
git clone https://github.com/gvadrevu/DocuPeek.git
cd DocuPeek/docupeek-vscode
npm install
npm run build
```

Press **`F5`** inside VS Code to launch an **Extension Development Host** window with DocuPeek loaded.

### Build & Package
```bash
npm run watch    # Rebuild automatically on file changes
npm run build    # Production build
npm run package  # Typecheck, build, and generate a distributable .vsix file
```

### Releasing a New Version
Both the VS Code Marketplace and Open VSX require a higher version number on every publish.

- **Via Git tag:** Bump the version with `npm run bump:patch` (or `bump:minor` / `bump:major`) inside `docupeek-vscode/`, commit `package.json` and `package-lock.json`, then tag and push (e.g. `git tag v1.0.1 && git push origin main v1.0.1`).
- **Via GitHub Actions UI:** Run **Release & Publish**, uncheck `dry_run`, and leave `version_bump` set to `patch` (or `minor` / `major`). The workflow skips already-published versions cleanly and commits the bumped version and tag back after publishing succeeds.

---

## Project Structure

```text
docupeek-vscode/
├── assets/
│   └── icon.png                        # 256×256 extension icon
├── esbuild.config.mjs                  # Bundles extension host & webview; copies static assets
├── package.json                        # Extension manifest & customEditors
└── src/
    ├── extension.ts                    # Activation, command registration
    ├── types/
    │   └── messages.ts                 # Shared host ↔ webview message types
    ├── providers/
    │   ├── DocuPeekProvider.ts         # Binary viewer (.pdf, .xlsx, .xls, .csv, .docx, .pptx)
    │   └── MarkdownProvider.ts         # Live-synced Markdown viewer
    ├── utils/
    │   └── webviewHtml.ts              # Nonce-based CSP webview template & helpers
    └── webview/
        ├── main.ts                     # Webview message router & toolbar
        ├── styles.css                  # Theme-aware styles
        └── renderers/                  # Format-specific rendering modules
            ├── pdfRenderer.ts
            ├── excelRenderer.ts
            ├── docxRenderer.ts
            ├── pptxRenderer.ts
            └── markdownRenderer.ts
```

---

## Known Limitations & Troubleshooting

- **Very large `.pptx` or complex SmartArt/animations:** Pure client-side parsing covers text, tables, shapes, images, and speaker notes accurately; complex Office animations and SmartArt may render statically.
- **Password-protected files:** Encrypted PDFs and Office documents must be unlocked before previewing.
- **Blank preview after updating:** Reload the editor window (`Ctrl+Shift+P` / `Cmd+Shift+P` → `Developer: Reload Window`).

---

## Contributing

Contributions are welcome! Feel free to open an [issue](https://github.com/gvadrevu/DocuPeek/issues) for bugs or feature requests, or submit a pull request:

1. Fork the repository.
2. Create a feature branch (`git checkout -b feature/my-feature`).
3. Commit your changes and push (`git push origin feature/my-feature`).
4. Open a Pull Request.

---

## Author & License

Created by **Gopal Vadrevu** ([@gvadrevu](https://github.com/gvadrevu)).  
Released under the [MIT License](./LICENSE).
