import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface BlockProps {
  title: string;
  description: string;
  command: string;
}

function CommandBlock({ title, description, command }: BlockProps) {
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
            CI/CD &amp; Publishing Guide
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            GitHub Actions workflows under <span className="font-mono">.github/workflows/</span>{' '}
            verify pull requests and automate releases to both VS Code Marketplace and Open VSX (Antigravity).
          </p>
        </div>

        <div className="space-y-6">
          <CommandBlock
            title="01. Local Build & F5 Debug"
            description="Run inside docupeek-vscode/ and press F5 in VS Code to launch the Extension Development Host."
            command={`cd docupeek-vscode\nnpm install\nnpm run typecheck\nnpm run build`}
          />

          <CommandBlock
            title="02. Claim Open VSX Namespace (One-Time)"
            description="Sign in at open-vsx.org with GitHub, link your Eclipse account, accept the Publisher Agreement, and claim gvadrevu."
            command={`npx --yes ovsx create-namespace gvadrevu -p <OPEN_VSX_TOKEN>`}
          />

          <CommandBlock
            title="03. Add GitHub Repository Secrets"
            description="Configure both secrets in GitHub → Settings → Secrets and variables → Actions (VSCE_PAT and OPEN_VSX_TOKEN)."
            command={`# Required secrets:\n# VSCE_PAT       -> Azure DevOps PAT (Marketplace: Manage)\n# OPEN_VSX_TOKEN -> Open VSX access token`}
          />

          <CommandBlock
            title="04. Bump Version & Release"
            description="Both VS Code Marketplace and Open VSX require a higher version on every publish. Use bump:patch (or minor/major) and push a matching tag, or trigger Release & Publish manually with version_bump set to patch."
            command={`cd docupeek-vscode && npm run bump:patch\ncd .. && git add docupeek-vscode/package.json docupeek-vscode/package-lock.json\ngit commit -m "chore: release v1.0.1"\ngit tag v1.0.1 && git push origin main v1.0.1`}
          />
        </div>
      </div>
    </div>
  );
}
