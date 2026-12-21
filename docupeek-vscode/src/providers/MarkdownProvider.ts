import * as vscode from 'vscode';
import * as path from 'node:path';
import { buildWebviewHtml, isSafeExternalUrl } from '../utils/webviewHtml';
import type { HostToWebviewMessage, WebviewToHostMessage } from '../types/messages';

export class MarkdownProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = 'docupeek.markdownPreview';

  constructor(private readonly context: vscode.ExtensionContext) {}

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    const fileName = path.posix.basename(document.uri.path);
    const parentDir = vscode.Uri.joinPath(document.uri, '..');

    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, 'dist'),
        parentDir,
        ...(vscode.workspace.workspaceFolders?.map((f) => f.uri) ?? []),
      ],
    };

    webviewPanel.webview.html = buildWebviewHtml(
      webviewPanel.webview,
      this.context.extensionUri
    );

    const post = (message: HostToWebviewMessage) => {
      void webviewPanel.webview.postMessage(message);
    };

    const sendMarkdown = () => {
      const text = document.getText();
      const baseUri = webviewPanel.webview.asWebviewUri(parentDir).toString();
      post({
        type: 'load',
        format: 'md',
        fileName,
        fileSizeBytes: Buffer.byteLength(text, 'utf8'),
        baseUri,
        text,
      });
    };

    const msgDisposable = webviewPanel.webview.onDidReceiveMessage(
      async (msg: WebviewToHostMessage) => {
        switch (msg.type) {
          case 'ready':
            sendMarkdown();
            break;

          case 'openRaw':
            await vscode.commands.executeCommand('vscode.openWith', document.uri, 'default');
            break;

          case 'revealInExplorer':
            await vscode.commands.executeCommand('revealInExplorer', document.uri);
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

          case 'showInfo':
            void vscode.window.showInformationMessage(msg.message);
            break;
        }
      }
    );

    // Debounced live edit sync
    let editTimer: NodeJS.Timeout | undefined;
    const changeDisposable = vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document.uri.toString() !== document.uri.toString()) return;
      if (editTimer) clearTimeout(editTimer);
      editTimer = setTimeout(sendMarkdown, 120);
    });

    // External file change watcher
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(parentDir, fileName)
    );
    watcher.onDidChange(() => {
      if (editTimer) clearTimeout(editTimer);
      editTimer = setTimeout(sendMarkdown, 150);
    });

    webviewPanel.onDidDispose(() => {
      if (editTimer) clearTimeout(editTimer);
      msgDisposable.dispose();
      changeDisposable.dispose();
      watcher.dispose();
    });
  }
}
