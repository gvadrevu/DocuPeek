import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CommandBlockProps {
  title: string;
  description: string;
  command: string;
}

function CommandBlock({ title, description, command }: CommandBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-6 last:border-b-0">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
            {description}
          </p>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3.5 rounded-md bg-slate-950 text-slate-100 dark:bg-slate-900 border border-slate-800 text-xs font-mono overflow-x-auto leading-relaxed">
        <code>{command}</code>
      </pre>
    </div>
  );
}

export function PublishView() {
  return (
    <div className="flex-1 overflow-y-auto bg-white dark:bg-slate-950">
      <div className="max-w-4xl mx-auto px-6 py-10 space-y-8">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Build, Debug & Publish
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            The complete extension lives in <span className="font-mono">docupeek-vscode/</span>.
            All commands below run cleanly with TypeScript strict mode and esbuild.
          </p>
        </div>

        <div className="space-y-6">
          <CommandBlock
            title="01. Install, Typecheck & Build"
            description="Installs extension dependencies, runs both extension-host and webview TypeScript checks, and compiles dist/ bundles plus offline KaTeX, highlight.js, and PDF.js worker assets."
            command={`cd docupeek-vscode\nnpm install\nnpm run typecheck\nnpm run build`}
          />

          <CommandBlock
            title="02. Debug in Extension Development Host (F5)"
            description="Open the docupeek-vscode folder in VS Code and press F5. The pre-configured .vscode/launch.json automatically builds and opens a sandboxed VS Code window with DocuPeek active. Click any .pdf, .xlsx, .csv, .docx, .pptx, or right-click a .md file to preview."
            command={`code docupeek-vscode\n# Then press F5 to launch the Extension Development Host`}
          />

          <CommandBlock
            title="03. Watch Mode"
            description="Rebuilds dist/extension.js and dist/webview/main.js automatically whenever you edit TypeScript or CSS files."
            command={`cd docupeek-vscode\nnpm run watch`}
          />

          <CommandBlock
            title="04. Package as a Distributable .vsix"
            description="Creates a lean 2.82 MB .vsix package (excluding node_modules because esbuild bundles all runtime code)."
            command={`cd docupeek-vscode\nnpm run package\n# Install locally in VS Code:\ncode --install-extension docupeek-1.0.0.vsix`}
          />

          <CommandBlock
            title="05. Publish to VS Code Marketplace"
            description="Set your publisher ID in docupeek-vscode/package.json, create an Azure DevOps PAT with Marketplace (Manage) scope, then log in and publish."
            command={`npm install -g @vscode/vsce\nvsce login <your-publisher-id>\nvsce publish --packagePath docupeek-1.0.0.vsix`}
          />

          <CommandBlock
            title="06. Publish to Open VSX (Antigravity, Cursor, VSCodium)"
            description="Sign in at open-vsx.org with GitHub, link your Eclipse account, accept the Publisher Agreement, create an access token, claim your namespace once, and publish."
            command={`npm install -g ovsx\novsx create-namespace <your-publisher-id> -p <OPEN_VSX_TOKEN>\novsx publish docupeek-1.0.0.vsix -p <OPEN_VSX_TOKEN>`}
          />
        </div>
      </div>
    </div>
  );
}
