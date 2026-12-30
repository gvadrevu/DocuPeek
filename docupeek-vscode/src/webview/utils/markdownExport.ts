import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import { buildStandalonePrintHtml, escapeHtmlText } from './exportMenu';

const MARKDOWN_PRINT_CSS = `
.dp-print-sheet {
  max-width: 820px;
  margin: 28px auto 48px;
  padding: 48px 56px;
  background: #ffffff;
  color: #1e293b;
  border-radius: 6px;
  box-shadow: 0 8px 28px rgba(15, 23, 42, 0.12);
}
.dp-md-docmeta {
  font-size: 12px;
  color: #64748b;
  padding-bottom: 12px;
  margin-bottom: 22px;
  border-bottom: 1px solid #e2e8f0;
}
h1, h2, h3, h4 {
  margin-top: 1.55em;
  margin-bottom: 0.5em;
  font-weight: 700;
  line-height: 1.25;
  color: #0f172a;
  page-break-after: avoid;
}
h1:first-child { margin-top: 0; font-size: 2em; }
h1, h2 { padding-bottom: 0.25em; border-bottom: 1px solid #e2e8f0; }
h2 { font-size: 1.38em; }
h3 { font-size: 1.14em; }
p { margin: 0.75em 0; }
ul, ol { margin: 0.65em 0; padding-left: 1.55em; }
li { margin: 0.28em 0; }
a { color: #0284c7; text-decoration: none; }
hr { border: 0; border-top: 1px solid #e2e8f0; margin: 1.6em 0; }
img { max-width: 100%; height: auto; border-radius: 4px; }
blockquote {
  margin: 1.1em 0;
  padding: 12px 16px;
  border: 1px solid #e2e8f0;
  border-left: 4px solid #64748b;
  border-radius: 6px;
  background: #f8fafc;
  color: #334155;
  page-break-inside: avoid;
}
blockquote > p:last-child { margin-bottom: 0; }
.dp-callout-title { font-size: 12px; font-weight: 700; margin-bottom: 4px; }
.dp-callout-note { border-color: #93c5fd !important; border-left-color: #2563eb !important; background: #eff6ff !important; color: #1e3a8a !important; }
.dp-callout-tip { border-color: #6ee7b7 !important; border-left-color: #059669 !important; background: #ecfdf5 !important; color: #065f46 !important; }
.dp-callout-important { border-color: #c4b5fd !important; border-left-color: #7c3aed !important; background: #f5f3ff !important; color: #4c1d95 !important; }
.dp-callout-warning { border-color: #fcd34d !important; border-left-color: #d97706 !important; background: #fffbeb !important; color: #78350f !important; }
.dp-callout-caution { border-color: #fca5a5 !important; border-left-color: #dc2626 !important; background: #fef2f2 !important; color: #7f1d1d !important; }
.dp-task-item { list-style: none; margin-left: -1.35em; display: flex; align-items: flex-start; gap: 8px; }
.dp-task-checkbox { margin-top: 0.35em; accent-color: #0284c7; }
.dp-task-done { opacity: 0.7; text-decoration: line-through; }
table { border-collapse: collapse; width: 100%; margin: 1.1em 0; font-size: 0.92em; page-break-inside: avoid; }
th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }
th { background: #f1f5f9; font-weight: 600; color: #0f172a; }
tbody tr:nth-child(even) { background: #f8fafc; }
:not(pre) > code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.88em;
  background: #f1f5f9;
  border: 1px solid #e2e8f0;
  padding: 1px 5px;
  border-radius: 3px;
}
.dp-code-wrap {
  margin: 1.1em 0;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  overflow: hidden;
  background: #f8fafc;
  page-break-inside: avoid;
}
.dp-code-header {
  display: flex;
  justify-content: space-between;
  padding: 5px 12px;
  background: #e2e8f0;
  font-size: 11px;
  font-weight: 600;
  color: #334155;
}
.dp-code-wrap pre {
  margin: 0;
  padding: 12px 14px;
  overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  background: #f8fafc;
  color: #0f172a;
}
.dp-diagram-card {
  margin: 1.2em 0;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  overflow: hidden;
  background: #ffffff;
  page-break-inside: avoid;
}
.dp-diagram-header {
  padding: 6px 12px;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
  font-size: 11px;
  font-weight: 600;
  color: #475569;
}
.dp-mermaid-stage { padding: 16px; display: flex; justify-content: center; }
.dp-mermaid-stage svg { max-width: 100%; height: auto; }
.dp-copy-btn, .dp-diagram-actions, .dp-mermaid-raw { display: none !important; }
.dp-katex-display { margin: 1.1em 0; text-align: center; }
`;

export function buildMarkdownStandaloneHtml(
  title: string,
  articleEl: HTMLElement,
  metaText: string,
  autoPrint: boolean
): string {
  const clone = articleEl.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.dp-copy-btn, .dp-diagram-actions, .dp-mermaid-raw').forEach((n) => n.remove());
  // Ensure diagrams are visible even if user toggled Source view before exporting
  clone.querySelectorAll('.dp-mermaid-stage.dp-hidden').forEach((n) => n.classList.remove('dp-hidden'));

  const bodyHtml = `<main class="dp-print-sheet">
    <div class="dp-md-docmeta">${escapeHtmlText(title)}${metaText ? `  ·  ${escapeHtmlText(metaText)}` : ''}</div>
    <article>${clone.innerHTML}</article>
  </main>`;

  return buildStandalonePrintHtml({
    title,
    bodyHtml,
    extraCss: MARKDOWN_PRINT_CSS,
    autoPrint,
  });
}

// ── Inline & Block Helpers ──────────────────────────────────────────────────

interface InlineStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  link?: string;
}

interface InlineSegment {
  text: string;
  style: InlineStyle;
}

function collectInlineSegments(node: Node, style: InlineStyle = {}): InlineSegment[] {
  const out: InlineSegment[] = [];
  if (node.nodeType === Node.TEXT_NODE) {
    const val = node.nodeValue ?? '';
    if (val) out.push({ text: val, style: { ...style } });
    return out;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return out;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') {
    out.push({ text: '\n', style: { ...style } });
    return out;
  }
  if (tag === 'input' && (el as HTMLInputElement).type === 'checkbox') {
    out.push({
      text: (el as HTMLInputElement).checked ? '☑ ' : '☐ ',
      style: { ...style },
    });
    return out;
  }
  if (el.classList.contains('katex-html')) {
    return out;
  }
  if (el.classList.contains('katex')) {
    const ann = el.querySelector('annotation[encoding="application/x-tex"]');
    const tex = ann?.textContent?.trim() || el.textContent?.trim() || '';
    if (tex) out.push({ text: tex, style: { ...style, code: true } });
    return out;
  }

  const nextStyle: InlineStyle = { ...style };
  if (tag === 'strong' || tag === 'b') nextStyle.bold = true;
  if (tag === 'em' || tag === 'i') nextStyle.italic = true;
  if (tag === 'u') nextStyle.underline = true;
  if (tag === 's' || tag === 'del' || tag === 'strike') nextStyle.strike = true;
  if (tag === 'code') nextStyle.code = true;
  if (tag === 'a') {
    const href = el.getAttribute('href') ?? '';
    if (/^(https?:|mailto:)/i.test(href)) nextStyle.link = href;
  }

  el.childNodes.forEach((child) => {
    out.push(...collectInlineSegments(child, nextStyle));
  });
  return out;
}

interface RasterizedImage {
  bytes: Uint8Array;
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Attempts to rasterize an inline SVG (e.g. a Mermaid diagram) to a white-backed PNG.
 * Returns null if the SVG cannot be exported without tainting the canvas (e.g. <foreignObject>).
 */
async function tryRasterizeSvg(svgEl: SVGSVGElement): Promise<RasterizedImage | null> {
  try {
    const rect = svgEl.getBoundingClientRect();
    const viewBox = svgEl.viewBox?.baseVal;
    const rawW = Math.max(200, Math.round(viewBox?.width || rect.width || 640));
    const rawH = Math.max(120, Math.round(viewBox?.height || rect.height || 360));
    const scale = Math.min(2, 1200 / rawW);
    const width = Math.round(rawW * scale);
    const height = Math.round(rawH * scale);

    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(rawW));
    clone.setAttribute('height', String(rawH));

    const svgXml = new XMLSerializer().serializeToString(clone);
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgXml)}`;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('SVG load failed'));
      img.src = svgDataUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/png');
    const b64 = dataUrl.split(',')[1] ?? '';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, dataUrl, width: rawW, height: rawH };
  } catch {
    return null;
  }
}

function getCalloutAccent(el: HTMLElement): { border: string; fill: string; text: string } {
  if (el.classList.contains('dp-callout-note')) return { border: '2563EB', fill: 'EFF6FF', text: '1E3A8A' };
  if (el.classList.contains('dp-callout-tip')) return { border: '059669', fill: 'ECFDF5', text: '065F46' };
  if (el.classList.contains('dp-callout-important')) return { border: '7C3AED', fill: 'F5F3FF', text: '4C1D95' };
  if (el.classList.contains('dp-callout-warning')) return { border: 'D97706', fill: 'FFFBEB', text: '78350F' };
  if (el.classList.contains('dp-callout-caution')) return { border: 'DC2626', fill: 'FEF2F2', text: '7F1D1D' };
  return { border: '64748B', fill: 'F8FAFC', text: '334155' };
}

// ── Markdown -> Native DOCX Export ──────────────────────────────────────────

function segmentsToDocxRuns(
  segments: InlineSegment[],
  defaults: { color?: string; size?: number; bold?: boolean } = {}
): Array<TextRun | ExternalHyperlink> {
  const children: Array<TextRun | ExternalHyperlink> = [];
  for (const seg of segments) {
    const parts = seg.text.split('\n');
    parts.forEach((part, idx) => {
      if (idx > 0) {
        children.push(new TextRun({ break: 1 }));
      }
      if (!part) return;
      const run = new TextRun({
        text: part,
        bold: seg.style.bold || defaults.bold,
        italics: seg.style.italic,
        underline: seg.style.underline ? {} : undefined,
        strike: seg.style.strike,
        font: seg.style.code ? 'Consolas' : 'Calibri',
        size: defaults.size ?? (seg.style.code ? 19 : 22),
        color: seg.style.link ? '0284C7' : defaults.color ?? '1E293B',
        shading: seg.style.code
          ? { type: ShadingType.SOLID, color: 'F1F5F9', fill: 'F1F5F9' }
          : undefined,
      });
      if (seg.style.link) {
        children.push(new ExternalHyperlink({ link: seg.style.link, children: [run] }));
      } else {
        children.push(run);
      }
    });
  }
  return children;
}

export async function exportMarkdownToDocx(
  articleEl: HTMLElement,
  title: string
): Promise<Uint8Array> {
  const bodyChildren: Array<Paragraph | Table> = [];

  const processList = (listEl: HTMLElement, ordered: boolean, level: number) => {
    let idx = 1;
    Array.from(listEl.children).forEach((child) => {
      if (child.tagName.toLowerCase() !== 'li') return;
      const li = child as HTMLElement;
      const nestedLists = Array.from(li.children).filter((c) =>
        ['ul', 'ol'].includes(c.tagName.toLowerCase())
      ) as HTMLElement[];

      const inlineClone = li.cloneNode(true) as HTMLElement;
      inlineClone.querySelectorAll(':scope > ul, :scope > ol').forEach((n) => n.remove());
      const segs = collectInlineSegments(inlineClone);
      const isTask = li.classList.contains('dp-task-item');
      const prefix = isTask ? '' : ordered ? `${idx++}. ` : '• ';

      bodyChildren.push(
        new Paragraph({
          children: [
            ...(prefix
              ? [new TextRun({ text: prefix, bold: ordered, font: 'Calibri', size: 22, color: '334155' })]
              : []),
            ...segmentsToDocxRuns(segs),
          ],
          indent: { left: 360 * (level + 1), hanging: isTask ? 0 : 180 },
          spacing: { after: 80, line: 276 },
        })
      );

      for (const nested of nestedLists) {
        processList(nested, nested.tagName.toLowerCase() === 'ol', level + 1);
      }
    });
  };

  for (const child of Array.from(articleEl.children)) {
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag.slice(1));
      const headingMap: Record<number, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
        1: HeadingLevel.HEADING_1,
        2: HeadingLevel.HEADING_2,
        3: HeadingLevel.HEADING_3,
        4: HeadingLevel.HEADING_4,
        5: HeadingLevel.HEADING_5,
        6: HeadingLevel.HEADING_6,
      };
      const sizes: Record<number, number> = { 1: 36, 2: 28, 3: 24, 4: 22, 5: 20, 6: 20 };
      bodyChildren.push(
        new Paragraph({
          heading: headingMap[level],
          children: segmentsToDocxRuns(collectInlineSegments(el), {
            bold: true,
            color: '0F172A',
            size: sizes[level],
          }),
          spacing: { before: level === 1 ? 120 : 240, after: 120 },
          border:
            level <= 2
              ? { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'E2E8F0', space: 4 } }
              : undefined,
        })
      );
      continue;
    }

    if (tag === 'p') {
      bodyChildren.push(
        new Paragraph({
          children: segmentsToDocxRuns(collectInlineSegments(el)),
          spacing: { after: 130, line: 290 },
        })
      );
      continue;
    }

    if (tag === 'hr') {
      bodyChildren.push(
        new Paragraph({
          children: [],
          border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1' } },
          spacing: { before: 160, after: 160 },
        })
      );
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      processList(el, tag === 'ol', 0);
      continue;
    }

    if (tag === 'blockquote') {
      const colors = getCalloutAccent(el);
      const titleEl = el.querySelector<HTMLElement>('.dp-callout-title');
      const lines: Paragraph[] = [];
      if (titleEl) {
        lines.push(
          new Paragraph({
            children: [
              new TextRun({
                text: titleEl.textContent?.trim() ?? '',
                bold: true,
                size: 20,
                color: colors.text,
                font: 'Calibri',
              }),
            ],
            spacing: { after: 60 },
          })
        );
      }
      const clone = el.cloneNode(true) as HTMLElement;
      clone.querySelector('.dp-callout-title')?.remove();
      const bodyParagraphs = Array.from(clone.querySelectorAll(':scope > p'));
      const sources = bodyParagraphs.length > 0 ? bodyParagraphs : [clone];
      for (const p of sources) {
        lines.push(
          new Paragraph({
            children: segmentsToDocxRuns(collectInlineSegments(p), { color: colors.text, size: 21 }),
            spacing: { after: 60, line: 276 },
          })
        );
      }
      bodyChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  children: lines,
                  shading: { type: ShadingType.SOLID, color: colors.fill, fill: colors.fill },
                  margins: { top: 120, bottom: 120, left: 180, right: 160 },
                  borders: {
                    left: { style: BorderStyle.SINGLE, size: 24, color: colors.border },
                    top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                    right: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                  },
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ children: [], spacing: { after: 120 } })
      );
      continue;
    }

    if (el.classList.contains('dp-code-wrap') || tag === 'pre') {
      const lang = el.querySelector('.dp-code-lang')?.textContent?.trim() ?? '';
      const code = el.querySelector('code')?.textContent ?? el.textContent ?? '';
      const codeLines = code.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
      const paras: Paragraph[] = [];
      if (lang && lang !== 'text') {
        paras.push(
          new Paragraph({
            children: [
              new TextRun({ text: lang.toUpperCase(), bold: true, size: 16, font: 'Calibri', color: '64748B' }),
            ],
            spacing: { after: 60 },
          })
        );
      }
      for (const line of codeLines) {
        paras.push(
          new Paragraph({
            children: [new TextRun({ text: line || ' ', font: 'Consolas', size: 18, color: '0F172A' })],
            spacing: { after: 20, line: 240 },
          })
        );
      }
      bodyChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  children: paras,
                  shading: { type: ShadingType.SOLID, color: 'F8FAFC', fill: 'F8FAFC' },
                  margins: { top: 120, bottom: 120, left: 160, right: 160 },
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  },
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ children: [], spacing: { after: 120 } })
      );
      continue;
    }

    if (el.classList.contains('dp-diagram-card')) {
      const svgEl = el.querySelector('svg');
      const raster = svgEl ? await tryRasterizeSvg(svgEl) : null;
      if (raster) {
        const maxW = 580;
        const w = Math.min(maxW, raster.width);
        const h = Math.round((raster.height / raster.width) * w);
        bodyChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new ImageRun({
                type: 'png',
                data: raster.bytes,
                transformation: { width: w, height: h },
              }),
            ],
            spacing: { before: 120, after: 160 },
          })
        );
      } else {
        const rawSrc = el.querySelector('.dp-mermaid-raw code')?.textContent?.trim() ?? '';
        const lines = rawSrc.split('\n').map(
          (line) =>
            new Paragraph({
              children: [new TextRun({ text: line || ' ', font: 'Consolas', size: 17, color: '334155' })],
              spacing: { after: 20 },
            })
        );
        bodyChildren.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({
                            text: 'MERMAID DIAGRAM SOURCE (Open in DocuPeek or Export HTML to view rendered SVG)',
                            bold: true,
                            size: 16,
                            font: 'Calibri',
                            color: '475569',
                          }),
                        ],
                        spacing: { after: 60 },
                      }),
                      ...lines,
                    ],
                    shading: { type: ShadingType.SOLID, color: 'F8FAFC', fill: 'F8FAFC' },
                    margins: { top: 100, bottom: 100, left: 140, right: 140 },
                  }),
                ],
              }),
            ],
          }),
          new Paragraph({ children: [], spacing: { after: 120 } })
        );
      }
      continue;
    }

    if (tag === 'table') {
      const trs = Array.from(el.querySelectorAll('tr'));
      if (trs.length === 0) continue;
      const rows = trs.map((tr, rIdx) => {
        const cells = Array.from(tr.children).filter((c) =>
          ['th', 'td'].includes(c.tagName.toLowerCase())
        ) as HTMLElement[];
        const isHeader = rIdx === 0 || cells.every((c) => c.tagName.toLowerCase() === 'th');
        return new TableRow({
          tableHeader: isHeader,
          children: cells.map(
            (cell) =>
              new TableCell({
                shading: isHeader
                  ? { type: ShadingType.SOLID, color: 'F1F5F9', fill: 'F1F5F9' }
                  : undefined,
                margins: { top: 80, bottom: 80, left: 120, right: 120 },
                children: [
                  new Paragraph({
                    children: segmentsToDocxRuns(collectInlineSegments(cell), {
                      bold: isHeader,
                      size: 20,
                      color: isHeader ? '0F172A' : '1E293B',
                    }),
                  }),
                ],
              })
          ),
        });
      });
      bodyChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows,
        }),
        new Paragraph({ children: [], spacing: { after: 120 } })
      );
      continue;
    }

    if (el.classList.contains('dp-katex-display')) {
      const tex =
        el.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim() ??
        el.textContent?.trim() ??
        '';
      if (tex) {
        bodyChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: tex, font: 'Consolas', size: 20, color: '0F172A' })],
            spacing: { before: 100, after: 120 },
          })
        );
      }
      continue;
    }

    // Fallback for generic wrapper elements
    const fallbackText = el.textContent?.trim();
    if (fallbackText) {
      bodyChildren.push(
        new Paragraph({
          children: segmentsToDocxRuns(collectInlineSegments(el)),
          spacing: { after: 100 },
        })
      );
    }
  }

  const doc = new Document({
    creator: 'DocuPeek',
    title,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: `${title}  ·  Page `, size: 16, color: '64748B', font: 'Calibri' }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '64748B', font: 'Calibri' }),
                  new TextRun({ text: ' of ', size: 16, color: '64748B', font: 'Calibri' }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '64748B', font: 'Calibri' }),
                ],
              }),
            ],
          }),
        },
        children: bodyChildren.length > 0 ? bodyChildren : [new Paragraph('')],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}

// ── Markdown -> Real Vector PDF Export ──────────────────────────────────────

function rgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export async function exportMarkdownToPdf(
  articleEl: HTMLElement,
  title: string
): Promise<Uint8Array> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 48;
  const maxW = pageW - margin * 2;
  const bottomLimit = pageH - 52;
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      pdf.addPage();
      y = margin;
    }
  };

  const writeWrapped = (
    text: string,
    opts: { size: number; lineH: number; bold?: boolean; italic?: boolean; mono?: boolean; color?: [number, number, number]; indent?: number }
  ) => {
    const indent = opts.indent ?? 0;
    pdf.setFont(opts.mono ? 'courier' : 'helvetica', opts.bold ? (opts.italic ? 'bolditalic' : 'bold') : opts.italic ? 'italic' : 'normal');
    pdf.setFontSize(opts.size);
    const [r, g, b] = opts.color ?? [30, 41, 59];
    pdf.setTextColor(r, g, b);

    const lines = pdf.splitTextToSize(text, maxW - indent) as string[];
    for (const line of lines) {
      ensureSpace(opts.lineH);
      pdf.text(line, margin + indent, y + opts.size * 0.82);
      y += opts.lineH;
    }
  };

  const getPlainWithCheckboxes = (el: HTMLElement): string =>
    collectInlineSegments(el)
      .map((s) => s.text)
      .join('')
      .replace(/[ \t]+/g, ' ')
      .trim();

  const drawList = (listEl: HTMLElement, ordered: boolean, level: number) => {
    let idx = 1;
    for (const child of Array.from(listEl.children)) {
      if (child.tagName.toLowerCase() !== 'li') continue;
      const li = child as HTMLElement;
      const nested = Array.from(li.children).filter((c) =>
        ['ul', 'ol'].includes(c.tagName.toLowerCase())
      ) as HTMLElement[];
      const clone = li.cloneNode(true) as HTMLElement;
      clone.querySelectorAll(':scope > ul, :scope > ol').forEach((n) => n.remove());
      const text = getPlainWithCheckboxes(clone);
      const isTask = li.classList.contains('dp-task-item');
      const bullet = isTask ? '' : ordered ? `${idx++}. ` : '• ';
      writeWrapped(`${bullet}${text}`, {
        size: 10.5,
        lineH: 15,
        indent: 14 * (level + 1),
      });
      y += 2;
      for (const n of nested) {
        drawList(n, n.tagName.toLowerCase() === 'ol', level + 1);
      }
    }
  };

  for (const child of Array.from(articleEl.children)) {
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (/^h[1-6]$/.test(tag)) {
      const level = Number(tag.slice(1));
      const sizeMap: Record<number, number> = { 1: 20, 2: 15, 3: 12.5, 4: 11, 5: 10.5, 6: 10 };
      const size = sizeMap[level] ?? 11;
      y += level === 1 ? 2 : 12;
      ensureSpace(size + 18);
      writeWrapped(getPlainWithCheckboxes(el), {
        size,
        lineH: size * 1.32,
        bold: true,
        color: [15, 23, 42],
      });
      if (level <= 2) {
        pdf.setDrawColor(226, 232, 240);
        pdf.setLineWidth(0.75);
        pdf.line(margin, y + 1, pageW - margin, y + 1);
        y += 8;
      } else {
        y += 4;
      }
      continue;
    }

    if (tag === 'p') {
      const txt = getPlainWithCheckboxes(el);
      if (txt) {
        writeWrapped(txt, { size: 10.5, lineH: 15.5 });
        y += 6;
      }
      continue;
    }

    if (tag === 'hr') {
      ensureSpace(16);
      pdf.setDrawColor(203, 213, 225);
      pdf.setLineWidth(0.75);
      pdf.line(margin, y + 6, pageW - margin, y + 6);
      y += 16;
      continue;
    }

    if (tag === 'ul' || tag === 'ol') {
      drawList(el, tag === 'ol', 0);
      y += 4;
      continue;
    }

    if (tag === 'blockquote') {
      const colors = getCalloutAccent(el);
      const titleEl = el.querySelector<HTMLElement>('.dp-callout-title');
      const clone = el.cloneNode(true) as HTMLElement;
      clone.querySelector('.dp-callout-title')?.remove();
      const bodyText = getPlainWithCheckboxes(clone);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      const wrapped = pdf.splitTextToSize(bodyText, maxW - 26) as string[];
      const boxH = 18 + (titleEl ? 14 : 0) + wrapped.length * 14;
      ensureSpace(boxH + 8);
      const [fr, fg, fb] = rgbTuple(colors.fill);
      const [br, bg, bb] = rgbTuple(colors.border);
      const [tr, tg, tb] = rgbTuple(colors.text);
      pdf.setFillColor(fr, fg, fb);
      pdf.rect(margin, y, maxW, boxH, 'F');
      pdf.setFillColor(br, bg, bb);
      pdf.rect(margin, y, 3.5, boxH, 'F');
      let innerY = y + 12;
      if (titleEl) {
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(tr, tg, tb);
        pdf.text(titleEl.textContent?.trim() ?? '', margin + 12, innerY);
        innerY += 14;
      }
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(tr, tg, tb);
      for (const line of wrapped) {
        pdf.text(line, margin + 12, innerY);
        innerY += 14;
      }
      y += boxH + 10;
      continue;
    }

    if (el.classList.contains('dp-code-wrap') || tag === 'pre') {
      const code = el.querySelector('code')?.textContent ?? el.textContent ?? '';
      const rawLines = code.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
      pdf.setFont('courier', 'normal');
      pdf.setFontSize(8.5);
      const wrappedLines: string[] = [];
      for (const rl of rawLines) {
        const sub = pdf.splitTextToSize(rl || ' ', maxW - 20) as string[];
        wrappedLines.push(...sub);
      }
      const lineH = 11.5;
      let startIdx = 0;
      while (startIdx < wrappedLines.length) {
        const avail = bottomLimit - y - 18;
        if (avail < lineH * 2) {
          pdf.addPage();
          y = margin;
        }
        const fit = Math.max(1, Math.floor((bottomLimit - y - 18) / lineH));
        const chunk = wrappedLines.slice(startIdx, startIdx + fit);
        const boxH = chunk.length * lineH + 16;
        pdf.setFillColor(248, 250, 252);
        pdf.setDrawColor(203, 213, 225);
        pdf.rect(margin, y, maxW, boxH, 'FD');
        pdf.setTextColor(15, 23, 42);
        let cy = y + 12;
        for (const line of chunk) {
          pdf.text(line, margin + 10, cy);
          cy += lineH;
        }
        y += boxH + 8;
        startIdx += fit;
      }
      continue;
    }

    if (el.classList.contains('dp-diagram-card')) {
      const svgEl = el.querySelector('svg');
      const raster = svgEl ? await tryRasterizeSvg(svgEl) : null;
      if (raster) {
        const ratio = raster.height / raster.width;
        let w = Math.min(maxW, raster.width * 0.78);
        let h = w * ratio;
        if (h > bottomLimit - margin - 20) {
          h = bottomLimit - margin - 20;
          w = h / ratio;
        }
        ensureSpace(h + 14);
        pdf.addImage(raster.dataUrl, 'PNG', margin + (maxW - w) / 2, y, w, h);
        y += h + 14;
      } else {
        const rawSrc = el.querySelector('.dp-mermaid-raw code')?.textContent?.trim() ?? '';
        writeWrapped(`[Mermaid Diagram — export as HTML or Print to render SVG]\n${rawSrc}`, {
          size: 8.5,
          lineH: 12,
          mono: true,
          color: [71, 85, 105],
          indent: 8,
        });
        y += 8;
      }
      continue;
    }

    if (tag === 'table') {
      const trs = Array.from(el.querySelectorAll('tr'));
      if (trs.length === 0) continue;
      const colCount = Math.max(
        1,
        ...trs.map(
          (tr) =>
            Array.from(tr.children).filter((c) => ['th', 'td'].includes(c.tagName.toLowerCase()))
              .length
        )
      );
      const colW = maxW / colCount;
      trs.forEach((tr, rIdx) => {
        const cells = Array.from(tr.children).filter((c) =>
          ['th', 'td'].includes(c.tagName.toLowerCase())
        ) as HTMLElement[];
        const isHeader = rIdx === 0 || cells.every((c) => c.tagName.toLowerCase() === 'th');
        pdf.setFont('helvetica', isHeader ? 'bold' : 'normal');
        pdf.setFontSize(9);
        const cellLines = cells.map(
          (c) => pdf.splitTextToSize(getPlainWithCheckboxes(c), colW - 10) as string[]
        );
        const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
        const rowH = maxLines * 12 + 10;
        ensureSpace(rowH);
        cells.forEach((_c, cIdx) => {
          const x = margin + cIdx * colW;
          if (isHeader) {
            pdf.setFillColor(241, 245, 249);
            pdf.setDrawColor(203, 213, 225);
            pdf.rect(x, y, colW, rowH, 'FD');
          } else {
            pdf.setDrawColor(203, 213, 225);
            pdf.rect(x, y, colW, rowH, 'D');
          }
          pdf.setTextColor(isHeader ? 15 : 30, isHeader ? 23 : 41, isHeader ? 42 : 59);
          cellLines[cIdx].forEach((line, lIdx) => {
            pdf.text(line, x + 5, y + 12 + lIdx * 12);
          });
        });
        y += rowH;
      });
      y += 10;
      continue;
    }

    if (el.classList.contains('dp-katex-display')) {
      const tex =
        el.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim() ??
        el.textContent?.trim() ??
        '';
      if (tex) {
        writeWrapped(tex, { size: 10, lineH: 14, mono: true, color: [15, 23, 42] });
        y += 6;
      }
      continue;
    }

    const fallback = getPlainWithCheckboxes(el);
    if (fallback) {
      writeWrapped(fallback, { size: 10, lineH: 14 });
      y += 4;
    }
  }

  // Stamp clean page footers across all pages
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(title, margin, pageH - 26);
    pdf.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 26, { align: 'right' });
  }

  return new Uint8Array(pdf.output('arraybuffer'));
}
