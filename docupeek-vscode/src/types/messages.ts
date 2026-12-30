export type SupportedFormat =
  | 'md'
  | 'markdown'
  | 'pdf'
  | 'xlsx'
  | 'xls'
  | 'csv'
  | 'docx'
  | 'pptx';

export type HostToWebviewMessage =
  | {
      type: 'load';
      format: SupportedFormat | string;
      fileName: string;
      fileSizeBytes: number;
      /** Relative document folder webview URI (used for local images inside Markdown). */
      baseUri?: string;
      /** UTF-8 text content for Markdown. */
      text?: string;
      /** Base64-encoded binary content for PDF (<=5 MB), Excel, DOCX, PPTX. */
      data?: string;
      /** Direct webview URI used for large PDFs (>5 MB) to avoid base64 overhead. */
      fileUri?: string;
    }
  | {
      type: 'saveAck';
      ok: boolean;
      message?: string;
    }
  | {
      type: 'error';
      fileName?: string;
      code?: 'ENCRYPTED' | 'CORRUPTED' | 'UNSUPPORTED' | 'READ_FAILED';
      message: string;
    };

export type WebviewToHostMessage =
  | { type: 'ready' }
  | { type: 'openExternal'; url: string }
  | { type: 'openRaw' }
  | { type: 'revealInExplorer' }
  | { type: 'saveMarkdown'; text: string }
  | { type: 'saveBinary'; base64: string }
  | {
      type: 'saveExport';
      defaultFileName: string;
      content: string;
      mimeLabel: string;
      extension: string;
      encoding?: 'utf8' | 'base64';
      inlineHljs?: boolean;
      inlineKatex?: boolean;
    }
  | {
      type: 'printHtml';
      title: string;
      html: string;
      inlineHljs?: boolean;
      inlineKatex?: boolean;
    }
  | { type: 'printDocument' }
  | { type: 'showInfo'; message: string };
