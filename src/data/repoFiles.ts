export interface RepoFile {
  path: string;
  folder: string;
  name: string;
  content: string;
  lines: number;
  bytes: number;
}

const rawModules = import.meta.glob<string>(
  [
    '/README.md',
    '/LICENSE',
    '/.github/workflows/*.yml',
    '/docupeek-vscode/package.json',
    '/docupeek-vscode/tsconfig.json',
    '/docupeek-vscode/tsconfig.webview.json',
    '/docupeek-vscode/esbuild.config.mjs',
    '/docupeek-vscode/README.md',
    '/docupeek-vscode/CHANGELOG.md',
    '/docupeek-vscode/LICENSE',
    '/docupeek-vscode/.vscodeignore',
    '/docupeek-vscode/.gitignore',
    '/docupeek-vscode/.vscode/*.json',
    '/docupeek-vscode/src/**/*.ts',
    '/docupeek-vscode/src/**/*.css',
  ],
  { query: '?raw', import: 'default', eager: true }
);

const FOLDER_ORDER = [
  'root',
  '.github/workflows',
  'docupeek-vscode',
  'docupeek-vscode/.vscode',
  'docupeek-vscode/src',
  'docupeek-vscode/src/types',
  'docupeek-vscode/src/utils',
  'docupeek-vscode/src/providers',
  'docupeek-vscode/src/webview',
  'docupeek-vscode/src/webview/renderers',
];

export const repoFiles: RepoFile[] = Object.entries(rawModules)
  .map(([fullPath, content]) => {
    const relPath = fullPath.replace(/^\//, '');
    const lastSlash = relPath.lastIndexOf('/');
    const folder = lastSlash === -1 ? 'root' : relPath.slice(0, lastSlash);
    const name = lastSlash === -1 ? relPath : relPath.slice(lastSlash + 1);
    return {
      path: relPath,
      folder,
      name,
      content,
      lines: content.split('\n').length,
      bytes: new TextEncoder().encode(content).byteLength,
    };
  })
  .sort((a, b) => {
    const fa = FOLDER_ORDER.indexOf(a.folder);
    const fb = FOLDER_ORDER.indexOf(b.folder);
    const orderDiff = (fa === -1 ? 99 : fa) - (fb === -1 ? 99 : fb);
    if (orderDiff !== 0) return orderDiff;
    return a.name.localeCompare(b.name);
  });

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
