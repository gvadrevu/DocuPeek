import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const isWatch = process.argv.includes('--watch');
const isProd = process.argv.includes('--production') || !isWatch;

const distDir = path.resolve('dist');
const webviewDist = path.join(distDir, 'webview');
const katexDist = path.join(webviewDist, 'katex');

function copyStaticAssets() {
  if (isProd && fs.existsSync(distDir)) {
    fs.rmSync(distDir, { recursive: true, force: true });
  }
  fs.mkdirSync(webviewDist, { recursive: true });
  fs.mkdirSync(path.join(katexDist, 'fonts'), { recursive: true });

  // Copy pdf.js worker locally for 100% offline rendering
  const workerCandidates = [
    path.resolve('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'),
    path.resolve('node_modules/pdfjs-dist/build/pdf.worker.mjs'),
  ];
  const workerSrc = workerCandidates.find((p) => fs.existsSync(p));
  if (workerSrc) {
    fs.copyFileSync(workerSrc, path.join(distDir, 'pdf.worker.min.mjs'));
  } else {
    console.warn('[DocuPeek] Warning: pdf.worker.min.mjs not found in pdfjs-dist');
  }

  // Copy pdf.js text layer CSS if present
  const pdfCss = path.resolve('node_modules/pdfjs-dist/web/pdf_viewer.css');
  if (fs.existsSync(pdfCss)) {
    fs.copyFileSync(pdfCss, path.join(webviewDist, 'pdf_viewer.css'));
  }

  // Copy KaTeX CSS & fonts for offline math rendering
  const katexCss = path.resolve('node_modules/katex/dist/katex.min.css');
  if (fs.existsSync(katexCss)) {
    fs.copyFileSync(katexCss, path.join(katexDist, 'katex.min.css'));
  }
  const katexFontsDir = path.resolve('node_modules/katex/dist/fonts');
  if (fs.existsSync(katexFontsDir)) {
    for (const file of fs.readdirSync(katexFontsDir)) {
      fs.copyFileSync(
        path.join(katexFontsDir, file),
        path.join(katexDist, 'fonts', file)
      );
    }
  }

  // Copy highlight.js Light & Dark themes for offline code highlighting
  const hljsLight = path.resolve('node_modules/highlight.js/styles/github.min.css');
  const hljsDark = path.resolve('node_modules/highlight.js/styles/github-dark.min.css');
  if (fs.existsSync(hljsLight)) {
    fs.copyFileSync(hljsLight, path.join(webviewDist, 'hljs-light.css'));
  }
  if (fs.existsSync(hljsDark)) {
    fs.copyFileSync(hljsDark, path.join(webviewDist, 'hljs-dark.css'));
  }
}

copyStaticAssets();

/** @type {esbuild.BuildOptions} */
const hostOptions = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  target: 'node20',
  external: ['vscode'],
  outfile: 'dist/extension.js',
  sourcemap: !isProd,
  minify: isProd,
  logLevel: 'info',
};

/** @type {esbuild.BuildOptions} */
const webviewOptions = {
  entryPoints: ['src/webview/main.ts', 'src/webview/styles.css'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  outdir: 'dist/webview',
  sourcemap: !isProd,
  minify: isProd,
  loader: {
    '.woff': 'dataurl',
    '.woff2': 'dataurl',
    '.ttf': 'dataurl',
    '.svg': 'text',
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify(isProd ? 'production' : 'development'),
  },
  logLevel: 'info',
};

if (isWatch) {
  const [hostCtx, webviewCtx] = await Promise.all([
    esbuild.context(hostOptions),
    esbuild.context(webviewOptions),
  ]);
  await Promise.all([hostCtx.watch(), webviewCtx.watch()]);
  console.log('[DocuPeek] Watching extension host and webview bundles...');
} else {
  await Promise.all([esbuild.build(hostOptions), esbuild.build(webviewOptions)]);
  console.log('[DocuPeek] Build complete.');
}
