import * as vscode from 'vscode';
import * as path from 'node:path';
import { buildWebviewHtml, getFileExtension, isSafeExternalUrl } from '../utils/webviewHtml';
import type { HostToWebviewMessage, WebviewToHostMessage } from '../types/messages';

const LARGE_PDF_THRESHOLD_BYTES = 5 * 1024 * 1024; // 5 MB

const SUPPORTED_BINARY_FORMATS = new Set(['pdf', 'xlsx', 'xls', 'csv', 'docx', 'pptx']);

export class DocuPeekProvider implements vscode.CustomReadonlyEditorProvider {
  public static readonly viewType = 'docupeek.binaryPreview';

  constructor(private readonly context: vscode.ExtensionContext) {}

  openCustomDocument(
    uri: vscode.Uri,
    _openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken
  ): vscode.CustomDocument {
    return { uri, dispose: () => {} };
  }

  async resolveCustomEditor(
    document: vscode.CustomDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    const fileName = path.posix.basename(document.uri.path);
    const ext = getFileExtension(fileName);
    const parentDir = vscode.Uri.joinPath(document.uri, '..');

    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, 'dist'),
        parentDir,
      ],
    };

    webviewPanel.webview.html = buildWebviewHtml(
      webviewPanel.webview,
      this.context.extensionUri
    );

    const post = (message: HostToWebviewMessage) => {
      void webviewPanel.webview.postMessage(message);
    };

    const sendDocument = async () => {
      if (!SUPPORTED_BINARY_FORMATS.has(ext)) {
        post({
          type: 'error',
          fileName,
          code: 'UNSUPPORTED',
          message: `DocuPeek does not support previewing ".${ext || 'unknown'}" files.`,
        });
        return;
      }

      try {
        const stat = await vscode.workspace.fs.stat(document.uri);

        // Stream large PDFs (>5 MB) via webview.asWebviewUri to prevent base64 memory bloat
        if (ext === 'pdf' && stat.size > LARGE_PDF_THRESHOLD_BYTES) {
          const fileUri = webviewPanel.webview.asWebviewUri(document.uri).toString();
          post({
            type: 'load',
            format: 'pdf',
            fileName,
            fileSizeBytes: stat.size,
            fileUri,
          });
          return;
        }

        const bytes = await vscode.workspace.fs.readFile(document.uri);
        post({
          type: 'load',
          format: ext,
          fileName,
          fileSizeBytes: bytes.byteLength,
          data: Buffer.from(bytes).toString('base64'),
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        post({
          type: 'error',
          fileName,
          code: 'READ_FAILED',
          message: `Unable to read file from workspace: ${message}`,
        });
      }
    };

    let suppressReloadUntil = 0;

    // Watch open file for external modifications and auto-reload preview
    let reloadTimer: NodeJS.Timeout | undefined;
    const scheduleReload = () => {
      if (Date.now() < suppressReloadUntil) return;
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        void sendDocument();
      }, 200);
    };

    // Wait for explicit webview 'ready' handshake before sending payload
    const msgDisposable = webviewPanel.webview.onDidReceiveMessage(
      async (msg: WebviewToHostMessage) => {
        switch (msg.type) {
          case 'ready':
            await sendDocument();
            break;

          case 'openExternal':
            if (isSafeExternalUrl(msg.url)) {
              await vscode.env.openExternal(vscode.Uri.parse(msg.url));
            } else {
              void vscode.window.showWarningMessage(
                `Blocked unsafe external link: ${msg.url}`
              );
            }
            break;

          case 'revealInExplorer':
            await vscode.commands.executeCommand('revealInExplorer', document.uri);
            break;

          case 'openRaw':
            await vscode.commands.executeCommand('vscode.openWith', document.uri, 'default');
            break;

          case 'saveBinary':
            try {
              suppressReloadUntil = Date.now() + 1000;
              await vscode.workspace.fs.writeFile(
                document.uri,
                Buffer.from(msg.base64, 'base64')
              );
              post({ type: 'saveAck', ok: true, message: `Saved ${fileName}` });
            } catch (err) {
              suppressReloadUntil = 0;
              const message = err instanceof Error ? err.message : String(err);
              post({ type: 'saveAck', ok: false, message });
            }
            break;

          case 'saveExport':
            await this.handleSaveExport(document.uri, msg);
            break;

          case 'showInfo':
            void vscode.window.showInformationMessage(msg.message);
            break;
        }
      }
    );

    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(parentDir, fileName)
    );
    watcher.onDidChange(scheduleReload);
    watcher.onDidCreate(scheduleReload);

    webviewPanel.onDidDispose(() => {
      if (reloadTimer) clearTimeout(reloadTimer);
      msgDisposable.dispose();
      watcher.dispose();
    });
  }

  private async handleSaveExport(
    sourceUri: vscode.Uri,
    msg: Extract<WebviewToHostMessage, { type: 'saveExport' }>
  ): Promise<void> {
    const defaultUri = vscode.Uri.joinPath(
      vscode.Uri.joinPath(sourceUri, '..'),
      msg.defaultFileName
    );
    const targetUri = await vscode.window.showSaveDialog({
      defaultUri,
      filters: {
        [msg.mimeLabel]: [msg.extension.replace(/^\./, '')],
      },
    });
    if (!targetUri) return;

    await vscode.workspace.fs.writeFile(
      targetUri,
      Buffer.from(msg.content, 'utf8')
    );
    void vscode.window.showInformationMessage(
      `Exported ${path.posix.basename(targetUri.path)}`
    );
  }
}
