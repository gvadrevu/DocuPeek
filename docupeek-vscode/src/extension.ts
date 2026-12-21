import * as vscode from 'vscode';
import { DocuPeekProvider } from './providers/DocuPeekProvider';
import { MarkdownProvider } from './providers/MarkdownProvider';
import { getFileExtension } from './utils/webviewHtml';

export function activate(context: vscode.ExtensionContext): void {
  const binaryProvider = new DocuPeekProvider(context);
  const markdownProvider = new MarkdownProvider(context);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      DocuPeekProvider.viewType,
      binaryProvider,
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      }
    ),
    vscode.window.registerCustomEditorProvider(
      MarkdownProvider.viewType,
      markdownProvider,
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      }
    ),
    vscode.commands.registerCommand('docupeek.openPreview', async (uri?: vscode.Uri) => {
      const target = uri ?? getActiveDocumentUri();
      if (!target) {
        void vscode.window.showInformationMessage('Select a supported document to preview.');
        return;
      }
      const ext = getFileExtension(target.path);
      const viewType =
        ext === 'md' || ext === 'markdown'
          ? MarkdownProvider.viewType
          : DocuPeekProvider.viewType;
      await vscode.commands.executeCommand('vscode.openWith', target, viewType);
    }),
    vscode.commands.registerCommand('docupeek.openRaw', async (uri?: vscode.Uri) => {
      const target = uri ?? getActiveDocumentUri();
      if (!target) return;
      await vscode.commands.executeCommand('vscode.openWith', target, 'default');
    })
  );
}

function getActiveDocumentUri(): vscode.Uri | undefined {
  const activeTabInput = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (
    activeTabInput instanceof vscode.TabInputText ||
    activeTabInput instanceof vscode.TabInputCustom
  ) {
    return activeTabInput.uri;
  }
  return vscode.window.activeTextEditor?.document.uri;
}

export function deactivate(): void {
  // Subscriptions are disposed automatically by VS Code.
}
