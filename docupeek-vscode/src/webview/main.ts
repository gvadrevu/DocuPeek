import type { HostToWebviewMessage, WebviewToHostMessage } from '../types/messages';
import { renderMarkdown, type RendererContext } from './renderers/markdownRenderer';
import { renderPdf } from './renderers/pdfRenderer';
import { renderExcel } from './renderers/excelRenderer';
import { renderDocx } from './renderers/docxRenderer';
import { renderPptx } from './renderers/pptxRenderer';

declare function acquireVsCodeApi(): {
  postMessage(message: WebviewToHostMessage): void;
  getState(): unknown;
  setState(state: unknown): void;
};

const vscode = acquireVsCodeApi();

const viewport = document.getElementById('dp-viewport')!;
const controls = document.getElementById('dp-format-controls')!;
const fileNameEl = document.getElementById('dp-file-name')!;
const fileBadgeEl = document.getElementById('dp-file-badge')!;
const fileMetaEl = document.getElementById('dp-file-meta')!;
const revealBtn = document.getElementById('dp-btn-reveal')!;
const rawBtn = document.getElementById('dp-btn-raw')!;

let cleanupActiveRenderer: (() => void) | null = null;

function isDarkTheme(): boolean {
  return (
    document.body.classList.contains('vscode-dark') ||
    document.body.classList.contains('vscode-high-contrast')
  );
}

function syncHighlightTheme() {
  const dark = isDarkTheme();
  const lightLink = document.querySelector<HTMLLinkElement>('link[data-hljs-theme="light"]');
  const darkLink = document.querySelector<HTMLLinkElement>('link[data-hljs-theme="dark"]');
  if (lightLink) lightLink.disabled = dark;
  if (darkLink) darkLink.disabled = !dark;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function showSkeleton() {
  viewport.innerHTML = `
    <div class="dp-skeleton-wrap" aria-label="Rendering document">
      <div class="dp-skeleton dp-sk-title"></div>
      <div class="dp-skeleton dp-sk-line"></div>
      <div class="dp-skeleton dp-sk-line dp-sk-short"></div>
      <div class="dp-skeleton dp-sk-block"></div>
      <div class="dp-skeleton dp-sk-line"></div>
      <div class="dp-skeleton dp-sk-line dp-sk-mid"></div>
    </div>
  `;
}

function showErrorState(title: string, detail: string) {
  controls.innerHTML = '';
  viewport.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'dp-error-state';

  const heading = document.createElement('h2');
  heading.textContent = title;

  const body = document.createElement('p');
  body.textContent = detail;

  const actions = document.createElement('div');
  actions.className = 'dp-error-actions';

  const openRawButton = document.createElement('button');
  openRawButton.type = 'button';
  openRawButton.className = 'dp-btn dp-btn-primary';
  openRawButton.textContent = 'Open Raw File';
  openRawButton.addEventListener('click', () => vscode.postMessage({ type: 'openRaw' }));

  const revealButton = document.createElement('button');
  revealButton.type = 'button';
  revealButton.className = 'dp-btn';
  revealButton.textContent = 'Reveal in Explorer';
  revealButton.addEventListener('click', () =>
    vscode.postMessage({ type: 'revealInExplorer' })
  );

  actions.append(openRawButton, revealButton);
  wrap.append(heading, body, actions);
  viewport.appendChild(wrap);
}

let toastTimer: number | undefined;

function showToast(message: string, isError = false) {
  let toast = document.querySelector<HTMLDivElement>('.dp-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }
  toast.className = isError ? 'dp-toast dp-toast-error' : 'dp-toast';
  toast.textContent = message;
  toast.classList.remove('dp-hidden');

  if (toastTimer !== undefined) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    toast?.classList.add('dp-hidden');
  }, 2400);
}

// Toolbar fixed actions
revealBtn.addEventListener('click', () => vscode.postMessage({ type: 'revealInExplorer' }));
rawBtn.addEventListener('click', () => vscode.postMessage({ type: 'openRaw' }));

// Observe VS Code theme class changes on <body>
syncHighlightTheme();
const themeObserver = new MutationObserver(syncHighlightTheme);
themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });

window.addEventListener('message', async (event: MessageEvent<HostToWebviewMessage>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'saveAck') {
    showToast(msg.message ?? (msg.ok ? 'Saved' : 'Save failed'), !msg.ok);
    return;
  }

  if (cleanupActiveRenderer) {
    cleanupActiveRenderer();
    cleanupActiveRenderer = null;
  }

  if (msg.type === 'error') {
    if (msg.fileName) {
      fileNameEl.textContent = msg.fileName;
      fileNameEl.title = msg.fileName;
    }
    fileBadgeEl.textContent = msg.code ?? 'ERR';
    fileMetaEl.textContent = '';
    const titleMap: Record<string, string> = {
      ENCRYPTED: 'File is encrypted or password-protected',
      CORRUPTED: 'Document could not be parsed',
      UNSUPPORTED: 'Unsupported file format',
      READ_FAILED: 'Unable to read file',
    };
    showErrorState(
      titleMap[msg.code ?? ''] ?? 'Unable to preview document',
      msg.message
    );
    return;
  }

  if (msg.type !== 'load') return;

  const format = msg.format.toLowerCase();
  fileNameEl.textContent = msg.fileName;
  fileNameEl.title = msg.fileName;
  fileBadgeEl.textContent = format.toUpperCase();
  fileMetaEl.textContent = formatBytes(msg.fileSizeBytes);
  rawBtn.textContent = format === 'md' || format === 'markdown' ? 'Edit Raw' : 'Raw';

  const ctx: RendererContext = {
    container: viewport,
    controls,
    postToHost: (m) => vscode.postMessage(m),
    isDarkTheme,
  };

  // Only show skeleton for binary docs so live Markdown typing never flickers
  if (format !== 'md' && format !== 'markdown') {
    showSkeleton();
  }

  try {
    switch (format) {
      case 'md':
      case 'markdown':
        cleanupActiveRenderer = await renderMarkdown(
          ctx,
          msg.text ?? '',
          msg.baseUri,
          msg.fileName
        );
        break;

      case 'pdf': {
        const workerSrc = document.body.dataset.pdfWorker ?? '';
        const source = msg.fileUri
          ? { url: msg.fileUri }
          : { data: base64ToUint8Array(msg.data ?? '') };
        cleanupActiveRenderer = await renderPdf(ctx, source, workerSrc, msg.fileName);
        break;
      }

      case 'xlsx':
      case 'xls':
      case 'csv':
        cleanupActiveRenderer = renderExcel(
          ctx,
          base64ToUint8Array(msg.data ?? ''),
          msg.fileName
        );
        break;

      case 'docx':
        cleanupActiveRenderer = await renderDocx(
          ctx,
          base64ToUint8Array(msg.data ?? ''),
          msg.fileName
        );
        break;

      case 'pptx':
        cleanupActiveRenderer = await renderPptx(
          ctx,
          base64ToUint8Array(msg.data ?? ''),
          msg.fileName
        );
        break;

      default:
        showErrorState(
          'Unsupported file format',
          `DocuPeek does not have a built-in renderer for ".${format}" files.`
        );
    }
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    showErrorState(`Failed to preview ${msg.fileName}`, detail);
  }
});

// Explicit handshake: notify extension host that webview is ready to receive data
vscode.postMessage({ type: 'ready' });
