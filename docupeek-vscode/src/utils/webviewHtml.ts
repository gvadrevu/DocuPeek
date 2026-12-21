import * as vscode from 'vscode';
import crypto from 'node:crypto';

export function buildWebviewHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri
): string {
  const nonce = crypto.randomBytes(16).toString('base64');

  const webviewBase = vscode.Uri.joinPath(extensionUri, 'dist', 'webview');
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(webviewBase, 'main.js'));
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(webviewBase, 'styles.css'));
  const katexCssUri = webview.asWebviewUri(
    vscode.Uri.joinPath(webviewBase, 'katex', 'katex.min.css')
  );
  const hljsLightUri = webview.asWebviewUri(
    vscode.Uri.joinPath(webviewBase, 'hljs-light.css')
  );
  const hljsDarkUri = webview.asWebviewUri(
    vscode.Uri.joinPath(webviewBase, 'hljs-dark.css')
  );
  const pdfCssUri = webview.asWebviewUri(
    vscode.Uri.joinPath(webviewBase, 'pdf_viewer.css')
  );
  const pdfWorkerUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'dist', 'pdf.worker.min.mjs')
  );

  // Strict nonce-based Content Security Policy.
  // script-src requires the random per-panel nonce (no unsafe-inline / unsafe-eval).
  const csp = [
    `default-src 'none'`,
    `img-src ${webview.cspSource} data: blob:`,
    `font-src ${webview.cspSource} data:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}' ${webview.cspSource}`,
    `worker-src ${webview.cspSource} blob:`,
    `connect-src ${webview.cspSource} data: blob:`,
  ].join('; ');

  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <link rel="stylesheet" href="${pdfCssUri}" />
  <link rel="stylesheet" href="${katexCssUri}" />
  <link rel="stylesheet" href="${hljsLightUri}" data-hljs-theme="light" />
  <link rel="stylesheet" href="${hljsDarkUri}" data-hljs-theme="dark" />
  <link rel="stylesheet" href="${styleUri}" />
  <title>DocuPeek Preview</title>
</head>
<body data-pdf-worker="${pdfWorkerUri}">
  <header id="dp-toolbar" role="toolbar" aria-label="Document preview toolbar">
    <div class="dp-toolbar-left">
      <span id="dp-file-badge" class="dp-badge">DOC</span>
      <span id="dp-file-name" class="dp-file-name" title="">Loading document…</span>
      <span id="dp-file-meta" class="dp-file-meta"></span>
    </div>
    <div id="dp-format-controls" class="dp-toolbar-center"></div>
    <div class="dp-toolbar-right">
      <button id="dp-btn-reveal" class="dp-btn" title="Reveal in Explorer" aria-label="Reveal in Explorer">
        Explorer
      </button>
      <button id="dp-btn-raw" class="dp-btn" title="Open Raw Source" aria-label="Open Raw Source">
        Raw
      </button>
    </div>
  </header>

  <main id="dp-viewport" class="dp-viewport" aria-live="polite">
    <div class="dp-skeleton-wrap" aria-label="Loading preview">
      <div class="dp-skeleton dp-sk-title"></div>
      <div class="dp-skeleton dp-sk-line"></div>
      <div class="dp-skeleton dp-sk-line dp-sk-short"></div>
      <div class="dp-skeleton dp-sk-block"></div>
      <div class="dp-skeleton dp-sk-line"></div>
      <div class="dp-skeleton dp-sk-line dp-sk-mid"></div>
    </div>
  </main>

  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

/**
 * Validates that an external URL uses an allowed web scheme before calling vscode.env.openExternal.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

/**
 * Returns the lowercase file extension without a leading dot.
 */
export function getFileExtension(filePath: string): string {
  const normalized = filePath.split('?')[0].split('#')[0];
  const lastDot = normalized.lastIndexOf('.');
  if (lastDot === -1 || lastDot === normalized.length - 1) {
    return '';
  }
  return normalized.slice(lastDot + 1).toLowerCase();
}
