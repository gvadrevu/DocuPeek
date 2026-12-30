import * as vscode from 'vscode';
import * as path from 'node:path';
import * as os from 'node:os';
import * as fs from 'node:fs/promises';
import * as crypto from 'node:crypto';
import type { WebviewToHostMessage } from '../types/messages';

const cssCache = new Map<string, string>();

async function readBundledCss(
  extensionUri: vscode.Uri,
  segments: string[]
): Promise<string> {
  const key = segments.join('/');
  const cached = cssCache.get(key);
  if (cached !== undefined) return cached;
  try {
    const uri = vscode.Uri.joinPath(extensionUri, ...segments);
    const bytes = await vscode.workspace.fs.readFile(uri);
    const text = Buffer.from(bytes).toString('utf8');
    cssCache.set(key, text);
    return text;
  } catch {
    return '';
  }
}

async function injectInlineAssets(
  html: string,
  extensionUri: vscode.Uri,
  inlineHljs?: boolean,
  inlineKatex?: boolean
): Promise<string> {
  if (!inlineHljs && !inlineKatex) return html;
  const styles: string[] = [];
  if (inlineHljs) {
    const hljsCss = await readBundledCss(extensionUri, ['dist', 'webview', 'hljs-light.css']);
    if (hljsCss) styles.push(hljsCss);
  }
  if (inlineKatex) {
    const katexCss = await readBundledCss(extensionUri, [
      'dist',
      'webview',
      'katex',
      'katex.min.css',
    ]);
    if (katexCss) styles.push(katexCss);
  }
  if (styles.length === 0) return html;
  const styleBlock = `<style data-docupeek-inlined="true">\n${styles.join('\n')}\n</style>`;
  if (html.includes('</head>')) {
    return html.replace('</head>', `${styleBlock}\n</head>`);
  }
  return `${styleBlock}\n${html}`;
}

export async function handleSaveExport(
  sourceUri: vscode.Uri,
  extensionUri: vscode.Uri,
  msg: Extract<WebviewToHostMessage, { type: 'saveExport' }>
): Promise<void> {
  const defaultUri = vscode.Uri.joinPath(
    vscode.Uri.joinPath(sourceUri, '..'),
    msg.defaultFileName
  );
  const ext = msg.extension.replace(/^\./, '');
  const targetUri = await vscode.window.showSaveDialog({
    defaultUri,
    filters: {
      [msg.mimeLabel]: [ext],
    },
  });
  if (!targetUri) return;

  try {
    let payload: Buffer;
    if (msg.encoding === 'base64') {
      payload = Buffer.from(msg.content, 'base64');
    } else {
      const textContent =
        ext.toLowerCase() === 'html'
          ? await injectInlineAssets(
              msg.content,
              extensionUri,
              msg.inlineHljs,
              msg.inlineKatex
            )
          : msg.content;
      payload = Buffer.from(textContent, 'utf8');
    }
    await vscode.workspace.fs.writeFile(targetUri, payload);
    void vscode.window.showInformationMessage(
      `Exported ${path.posix.basename(targetUri.path)}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    void vscode.window.showErrorMessage(`Export failed: ${message}`);
  }
}

export async function handlePrintHtml(
  sourceUri: vscode.Uri,
  extensionUri: vscode.Uri,
  msg: Extract<WebviewToHostMessage, { type: 'printHtml' }>
): Promise<void> {
  const preparedHtml = await injectInlineAssets(
    msg.html,
    extensionUri,
    msg.inlineHljs,
    msg.inlineKatex
  );

  // On remote or web hosts the extension temp folder isn't accessible to the user's browser;
  // fall back to saving a self-contained printable HTML file they can open locally.
  if (vscode.env.remoteName || vscode.env.uiKind === vscode.UIKind.Web) {
    const stem = msg.title.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-') || 'document';
    await handleSaveExport(sourceUri, extensionUri, {
      type: 'saveExport',
      defaultFileName: `${stem}-print.html`,
      content: preparedHtml,
      mimeLabel: 'HTML Files',
      extension: 'html',
      encoding: 'utf8',
    });
    void vscode.window.showInformationMessage(
      'Open the saved HTML file in your browser and press Ctrl/Cmd+P to print or save as PDF.'
    );
    return;
  }

  try {
    const safeStem =
      msg.title.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 40) ||
      'document';
    const hash = crypto.randomBytes(6).toString('hex');
    const tmpPath = path.join(os.tmpdir(), `docupeek-print-${safeStem}-${hash}.html`);
    await fs.writeFile(tmpPath, preparedHtml, 'utf8');

    const opened = await vscode.env.openExternal(vscode.Uri.file(tmpPath));
    if (!opened) {
      throw new Error('Default browser could not be launched.');
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    void vscode.window.showWarningMessage(
      `Could not open print preview in browser (${message}). Saving printable HTML instead.`
    );
    const stem = msg.title.replace(/\.[^.]+$/, '') || 'document';
    await handleSaveExport(sourceUri, extensionUri, {
      type: 'saveExport',
      defaultFileName: `${stem}-print.html`,
      content: preparedHtml,
      mimeLabel: 'HTML Files',
      extension: 'html',
      encoding: 'utf8',
    });
  }
}

export async function handlePrintDocument(sourceUri: vscode.Uri): Promise<void> {
  if (vscode.env.remoteName || vscode.env.uiKind === vscode.UIKind.Web) {
    void vscode.window.showInformationMessage(
      'Download this PDF locally and open it in your PDF viewer or browser to print.'
    );
    return;
  }
  try {
    const opened = await vscode.env.openExternal(sourceUri);
    if (!opened) {
      void vscode.window.showWarningMessage(
        'Could not launch default PDF viewer. Use Explorer to open and print the file.'
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    void vscode.window.showWarningMessage(`Unable to open file for printing: ${message}`);
  }
}
