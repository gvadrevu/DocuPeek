import { renderAsync } from 'docx-preview';
import DOMPurify from 'dompurify';
import type { RendererContext } from './markdownRenderer';
import {
  buildStandalonePrintHtml,
  createExportMenu,
  stripExtension,
} from '../utils/exportMenu';

export async function renderDocx(
  ctx: RendererContext,
  data: Uint8Array,
  fileName: string
): Promise<() => void> {
  const { container, controls, postToHost } = ctx;

  container.innerHTML = '';
  const scroller = document.createElement('div');
  scroller.className = 'dp-docx-scroller';

  const stage = document.createElement('div');
  stage.className = 'dp-docx-stage';
  scroller.appendChild(stage);
  container.appendChild(scroller);

  // Copy Uint8Array into a standalone ArrayBuffer to avoid offset surprises
  const arrayBuffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);

  try {
    await renderAsync(arrayBuffer, stage, undefined, {
      className: 'dp-docx',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      ignoreFonts: false,
      breakPages: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
      useBase64URL: true,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypted|password/i.test(msg)) {
      throw new Error('This Word document is encrypted or password-protected.');
    }
    throw new Error(`Unable to render DOCX document: ${msg}`);
  }

  // Sanitize rendered DOM while keeping safe inline layout styles produced by docx-preview
  const cleanHtml = DOMPurify.sanitize(stage.innerHTML, {
    ADD_TAGS: ['style'],
    ADD_ATTR: ['style', 'class', 'colspan', 'rowspan'],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed'],
  });
  stage.innerHTML = cleanHtml;

  // Intercept external links safely
  stage.addEventListener('click', (event) => {
    const anchor = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href]');
    if (!anchor) return;
    const href = anchor.getAttribute('href') ?? '';
    if (/^(https?:|mailto:)/i.test(href)) {
      event.preventDefault();
      postToHost({ type: 'openExternal', url: href });
    }
  });

  const buildDocxStandaloneHtml = (autoPrint: boolean) =>
    buildStandalonePrintHtml({
      title: fileName,
      bodyHtml: `<main class="dp-docx-export-stage">${stage.innerHTML}</main>`,
      extraCss: `
        .dp-docx-export-stage { display: flex; flex-direction: column; align-items: center; padding: 24px 0; }
        .dp-docx-wrapper { background: transparent !important; padding: 0 !important; }
        section.dp-docx { box-shadow: 0 4px 18px rgba(0,0,0,0.16); margin-bottom: 24px; background: #fff; color: #111827; }
        @media print {
          .dp-docx-export-stage { padding: 0 !important; display: block !important; }
          section.dp-docx { box-shadow: none !important; margin: 0 !important; page-break-after: always; }
          section.dp-docx:last-child { page-break-after: auto; }
        }
      `,
      autoPrint,
    });

  // Toolbar controls: zoom, print (system browser), export menu
  let zoom = 100;
  controls.innerHTML = '';

  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'dp-btn';
  zoomOutBtn.textContent = '−';

  const zoomLabel = document.createElement('span');
  zoomLabel.className = 'dp-readout';
  zoomLabel.textContent = '100%';

  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'dp-btn';
  zoomInBtn.textContent = '+';

  const applyZoom = (next: number) => {
    zoom = Math.max(50, Math.min(200, next));
    stage.style.transform = `scale(${zoom / 100})`;
    stage.style.transformOrigin = 'top center';
    zoomLabel.textContent = `${zoom}%`;
  };
  zoomOutBtn.addEventListener('click', () => applyZoom(zoom - 10));
  zoomInBtn.addEventListener('click', () => applyZoom(zoom + 10));

  const openPrintPreview = () => {
    postToHost({
      type: 'printHtml',
      title: fileName,
      html: buildDocxStandaloneHtml(true),
    });
  };

  const printBtn = document.createElement('button');
  printBtn.type = 'button';
  printBtn.className = 'dp-btn';
  printBtn.textContent = 'Print';
  printBtn.title = 'Open print-ready preview in your browser (supports Save as PDF)';
  printBtn.addEventListener('click', openPrintPreview);

  const exportMenu = createExportMenu([
    {
      label: 'HTML Document',
      hint: '.html',
      onSelect: () => {
        postToHost({
          type: 'saveExport',
          defaultFileName: `${stripExtension(fileName)}.html`,
          content: buildDocxStandaloneHtml(false),
          mimeLabel: 'HTML Files',
          extension: 'html',
        });
      },
    },
    {
      label: 'Print / Save as PDF',
      hint: 'Browser',
      onSelect: openPrintPreview,
    },
  ]);

  controls.append(zoomOutBtn, zoomLabel, zoomInBtn, printBtn, exportMenu.button);

  return () => {
    exportMenu.dispose();
  };
}
