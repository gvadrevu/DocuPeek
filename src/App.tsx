import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { SourceExplorer } from './components/SourceExplorer';
import { ArchitectureView } from './components/ArchitectureView';
import { PublishView } from './components/PublishView';

type Tab = 'source' | 'architecture' | 'publish';

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('source');
  const [dark, setDark] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  return (
    <div className="h-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* 3-Zone Top Bar */}
      <header className="h-14 shrink-0 flex items-center justify-between gap-8 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        {/* Zone 1: Wordmark */}
        <a
          href="#source"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('source');
          }}
          className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          DocuPeek
        </a>

        {/* Zone 2: Primary Navigation */}
        <nav className="flex items-center gap-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('source')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'source'
                ? 'border-sky-600 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Source Files
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('architecture')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'architecture'
                ? 'border-sky-600 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Architecture
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('publish')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'publish'
                ? 'border-sky-600 text-slate-900 dark:text-slate-100'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            Build &amp; Publish
          </button>
        </nav>

        {/* Zone 3: Single Action */}
        <button
          type="button"
          onClick={() => setDark((d) => !d)}
          aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          {dark ? 'Light' : 'Dark'}
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 flex flex-col">
        {activeTab === 'source' && <SourceExplorer />}
        {activeTab === 'architecture' && <ArchitectureView />}
        {activeTab === 'publish' && <PublishView />}
      </main>
    </div>
  );
}
