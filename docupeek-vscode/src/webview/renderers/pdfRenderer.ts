import * as pdfjsLib from 'pdfjs-dist';
import type { RendererContext } from './markdownRenderer';
import { createExportMenu, stripExtension } from '../utils/exportMenu';

export type PdfSource = { url: string } | { data: Uint8Array };

interface SearchHit {
  pageNumber: number;
  snippet: string;
}

export async function renderPdf(
  ctx: RendererContext,
  source: PdfSource,
  workerSrc: string,
  fileName = 'document.pdf'
): Promise<() => void> {
  const { container, controls, postToHost } = ctx;
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

  let pdf: pdfjsLib.PDFDocumentProxy;
  try {
    pdf = await pdfjsLib.getDocument(source).promise;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/password/i.test(msg)) {
      throw new Error('This PDF is password-protected. Unlock it before previewing.');
    }
    throw new Error(`Unable to parse PDF document: ${msg}`);
  }

  let scale = 1.25;
  let currentPage = 1;
  let showThumbs = pdf.numPages > 1;
  let searchQuery = '';
  let searchHits: SearchHit[] = [];
  let activeHitIdx = -1;
  let disposed = false;
  let renderGeneration = 0;

  // Track active observers & in-flight render tasks so zoom/dispose cancels cleanly
  let pageObserver: IntersectionObserver | null = null;
  let thumbObserver: IntersectionObserver | null = null;
  const activePageTasks = new Map<number, pdfjsLib.RenderTask>();
  const renderedPages = new Set<number>();
  const renderedThumbs = new Set<number>();
  const pageTextCache = new Map<number, string>();
  const pageBaseSizes = new Map<number, { width: number; height: number }>();

  // Sample page 1 dimensions immediately for instant placeholder sizing
  const firstPage = await pdf.getPage(1);
  const firstBaseVp = firstPage.getViewport({ scale: 1 });
  const defaultSize = { width: firstBaseVp.width, height: firstBaseVp.height };
  pageBaseSizes.set(1, defaultSize);

  // Build layout: thumbnail sidebar + search bar + lazy-rendered stage
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'dp-pdf-layout';

  const thumbSidebar = document.createElement('aside');
  thumbSidebar.className = showThumbs ? 'dp-pdf-thumbs' : 'dp-pdf-thumbs dp-hidden';
  thumbSidebar.setAttribute('aria-label', 'Page thumbnails');

  const stageWrap = document.createElement('div');
  stageWrap.className = 'dp-pdf-stage-wrap';

  const searchBar = document.createElement('div');
  searchBar.className = 'dp-pdf-search dp-hidden';
  searchBar.innerHTML = `
    <input type="search" class="dp-input" placeholder="Find in PDF…" aria-label="Find in PDF" />
    <span class="dp-search-count"></span>
    <button type="button" class="dp-btn" data-action="prev-hit">Prev</button>
    <button type="button" class="dp-btn" data-action="next-hit">Next</button>
    <button type="button" class="dp-btn" data-action="close-search">Close</button>
  `;

  const stage = document.createElement('div');
  stage.className = 'dp-pdf-stage';

  stageWrap.append(searchBar, stage);
  root.append(thumbSidebar, stageWrap);
  container.appendChild(root);

  // Toolbar controls
  controls.innerHTML = '';
  const thumbToggle = makeBtn(showThumbs ? 'Hide Pages' : 'Pages', () => {
    showThumbs = !showThumbs;
    thumbSidebar.classList.toggle('dp-hidden', !showThumbs);
    thumbToggle.textContent = showThumbs ? 'Hide Pages' : 'Pages';
  });

  const prevPageBtn = makeBtn('‹', () => jumpToPage(currentPage - 1), 'Previous page');
  const pageInput = document.createElement('input');
  pageInput.type = 'number';
  pageInput.min = '1';
  pageInput.max = String(pdf.numPages);
  pageInput.value = '1';
  pageInput.className = 'dp-page-input';
  pageInput.setAttribute('aria-label', 'Current page number');
  pageInput.addEventListener('change', () => {
    const val = Number(pageInput.value);
    if (Number.isFinite(val)) jumpToPage(val);
  });

  const pageTotal = document.createElement('span');
  pageTotal.className = 'dp-readout';
  pageTotal.textContent = `/ ${pdf.numPages}`;
  const nextPageBtn = makeBtn('›', () => jumpToPage(currentPage + 1), 'Next page');

  const zoomOutBtn = makeBtn('−', () => setScale(scale - 0.2), 'Zoom out');
  const zoomLabel = document.createElement('span');
  zoomLabel.className = 'dp-readout';
  zoomLabel.textContent = `${Math.round(scale * 100)}%`;
  const zoomInBtn = makeBtn('+', () => setScale(scale + 0.2), 'Zoom in');
  const fitWidthBtn = makeBtn('Fit Width', fitWidth, 'Fit page width');
  const fitPageBtn = makeBtn('Fit Page', fitPage, 'Fit full page');
  const findBtn = makeBtn('Find', openSearch, 'Search document (Ctrl/Cmd+F)');

  const printBtn = makeBtn('Print', () => {
    postToHost({ type: 'printDocument' });
  }, 'Open PDF in default system viewer to print');

  const exportMenu = createExportMenu([
    {
      label: 'Extract Plain Text',
      hint: '.txt',
      onSelect: async () => {
        const prev = exportMenu.button.textContent;
        exportMenu.button.textContent = 'Exporting…';
        exportMenu.button.disabled = true;
        try {
          const chunks: string[] = [];
          for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            let text = pageTextCache.get(pageNum);
            if (text === undefined) {
              const page = await pdf.getPage(pageNum);
              const content = await page.getTextContent();
              text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
              pageTextCache.set(pageNum, text);
            }
            chunks.push(`--- Page ${pageNum} ---\n${text.trim()}`);
          }
          postToHost({
            type: 'saveExport',
            defaultFileName: `${stripExtension(fileName)}.txt`,
            content: chunks.join('\n\n'),
            mimeLabel: 'Text Files',
            extension: 'txt',
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          postToHost({ type: 'showInfo', message: `Text export failed: ${msg}` });
        } finally {
          exportMenu.button.textContent = prev;
          exportMenu.button.disabled = false;
        }
      },
    },
  ]);

  controls.append(
    thumbToggle,
    prevPageBtn,
    pageInput,
    pageTotal,
    nextPageBtn,
    zoomOutBtn,
    zoomLabel,
    zoomInBtn,
    fitWidthBtn,
    fitPageBtn,
    findBtn,
    printBtn,
    exportMenu.button
  );

  const pageElements = new Map<number, HTMLElement>();
  const thumbElements = new Map<number, HTMLElement>();

  function cancelActiveTasks() {
    for (const task of activePageTasks.values()) {
      try {
        task.cancel();
      } catch {
        // Ignore cancellation errors
      }
    }
    activePageTasks.clear();
  }

  async function ensurePageRendered(pageNum: number, generation: number) {
    if (disposed || generation !== renderGeneration || renderedPages.has(pageNum)) return;
    const wrapper = pageElements.get(pageNum);
    if (!wrapper) return;
    renderedPages.add(pageNum);

    try {
      const page = await pdf.getPage(pageNum);
      if (disposed || generation !== renderGeneration) return;

      const baseVp = page.getViewport({ scale: 1 });
      pageBaseSizes.set(pageNum, { width: baseVp.width, height: baseVp.height });

      const viewport = page.getViewport({ scale });
      wrapper.style.width = `${viewport.width}px`;
      wrapper.style.height = `${viewport.height}px`;
      wrapper.innerHTML = '';

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      const textLayerDiv = document.createElement('div');
      textLayerDiv.className = 'textLayer';
      textLayerDiv.style.width = `${viewport.width}px`;
      textLayerDiv.style.height = `${viewport.height}px`;
      textLayerDiv.style.setProperty('--scale-factor', String(scale));

      wrapper.append(canvas, textLayerDiv);

      const ctx2d = canvas.getContext('2d');
      if (ctx2d) {
        const task = page.render({
          canvasContext: ctx2d,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        activePageTasks.set(pageNum, task);
        await task.promise;
        activePageTasks.delete(pageNum);
      }

      if (disposed || generation !== renderGeneration) return;

      const textContent = await page.getTextContent();
      if (disposed || generation !== renderGeneration) return;

      const textLayer = new pdfjsLib.TextLayer({
        textContentSource: textContent,
        container: textLayerDiv,
        viewport,
      });
      await textLayer.render();

      if (!pageTextCache.has(pageNum)) {
        const joined = textContent.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ');
        pageTextCache.set(pageNum, joined);
      }

      if (searchQuery) {
        highlightMatchesInLayer(textLayerDiv, searchQuery);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'RenderingCancelledException') {
        renderedPages.delete(pageNum);
        return;
      }
      renderedPages.delete(pageNum);
    }
  }

  function buildLazyPagePlaceholders() {
    renderGeneration++;
    const generation = renderGeneration;
    cancelActiveTasks();
    pageObserver?.disconnect();
    renderedPages.clear();
    pageElements.clear();
    stage.innerHTML = '';
    zoomLabel.textContent = `${Math.round(scale * 100)}%`;

    pageObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const num = Number((entry.target as HTMLElement).dataset.page);
          if (num >= 1) void ensurePageRendered(num, generation);
        }
      },
      { root: stage, rootMargin: '420px 0px', threshold: 0.01 }
    );

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const size = pageBaseSizes.get(pageNum) ?? defaultSize;
      const wrapper = document.createElement('section');
      wrapper.className = 'dp-pdf-page dp-pdf-placeholder';
      wrapper.dataset.page = String(pageNum);
      wrapper.style.width = `${size.width * scale}px`;
      wrapper.style.height = `${size.height * scale}px`;
      wrapper.innerHTML = `<div class="dp-pdf-page-hint">Page ${pageNum}</div>`;
      stage.appendChild(wrapper);
      pageElements.set(pageNum, wrapper);
      pageObserver.observe(wrapper);
    }

    // Eagerly kick off page 1 (or current page) for instant paint
    void ensurePageRendered(currentPage, generation);
  }

  async function ensureThumbRendered(pageNum: number) {
    if (disposed || renderedThumbs.has(pageNum)) return;
    const item = thumbElements.get(pageNum);
    const canvas = item?.querySelector('canvas');
    if (!canvas) return;
    renderedThumbs.add(pageNum);

    try {
      const page = await pdf.getPage(pageNum);
      if (disposed) return;
      const vp = page.getViewport({ scale: 0.22 });
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx2d = canvas.getContext('2d');
      if (ctx2d) {
        await page.render({ canvasContext: ctx2d, viewport: vp }).promise;
      }
    } catch {
      renderedThumbs.delete(pageNum);
    }
  }

  function buildLazyThumbnails() {
    thumbObserver?.disconnect();
    renderedThumbs.clear();
    thumbElements.clear();
    thumbSidebar.innerHTML = '';

    thumbObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const num = Number((entry.target as HTMLElement).dataset.page);
          if (num >= 1) void ensureThumbRendered(num);
        }
      },
      { root: thumbSidebar, rootMargin: '240px 0px', threshold: 0.01 }
    );

    const aspect = defaultSize.height / defaultSize.width;
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const item = document.createElement('button');
      item.type = 'button';
      item.dataset.page = String(pageNum);
      item.className = pageNum === currentPage ? 'dp-thumb dp-active' : 'dp-thumb';
      item.addEventListener('click', () => jumpToPage(pageNum));

      const canvas = document.createElement('canvas');
      canvas.width = 112;
      canvas.height = Math.max(80, Math.round(112 * aspect));
      const label = document.createElement('span');
      label.textContent = String(pageNum);

      item.append(canvas, label);
      thumbSidebar.appendChild(item);
      thumbElements.set(pageNum, item);
      thumbObserver.observe(item);
    }
  }

  function setActivePage(pageNum: number) {
    currentPage = Math.max(1, Math.min(pdf.numPages, pageNum));
    pageInput.value = String(currentPage);
    thumbElements.forEach((el, num) => {
      el.classList.toggle('dp-active', num === currentPage);
    });
  }

  function jumpToPage(pageNum: number) {
    setActivePage(pageNum);
    const el = pageElements.get(currentPage);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      void ensurePageRendered(currentPage, renderGeneration);
    }
  }

  async function setScale(next: number) {
    const clamped = Math.max(0.4, Math.min(3.5, Math.round(next * 100) / 100));
    if (clamped === scale) return;
    scale = clamped;
    buildLazyPagePlaceholders();
    const target = pageElements.get(currentPage);
    target?.scrollIntoView({ block: 'start' });
  }

  async function fitWidth() {
    const page = await pdf.getPage(currentPage);
    const baseVp = page.getViewport({ scale: 1 });
    const available = Math.max(300, stage.clientWidth - 48);
    await setScale(available / baseVp.width);
  }

  async function fitPage() {
    const page = await pdf.getPage(currentPage);
    const baseVp = page.getViewport({ scale: 1 });
    const availW = Math.max(300, stage.clientWidth - 48);
    const availH = Math.max(300, stage.clientHeight - 48);
    await setScale(Math.min(availW / baseVp.width, availH / baseVp.height));
  }

  // Track active page while scrolling
  stage.addEventListener('scroll', () => {
    const stageTop = stage.getBoundingClientRect().top + 80;
    for (const [pageNum, el] of pageElements.entries()) {
      const rect = el.getBoundingClientRect();
      if (rect.top <= stageTop && rect.bottom >= stageTop) {
        if (currentPage !== pageNum) setActivePage(pageNum);
        break;
      }
    }
  });

  // Search bar logic (lazily extracts text across unrendered pages on demand)
  const searchInput = searchBar.querySelector<HTMLInputElement>('input')!;
  const searchCount = searchBar.querySelector<HTMLElement>('.dp-search-count')!;
  let searchToken = 0;

  function openSearch() {
    searchBar.classList.remove('dp-hidden');
    searchInput.focus();
    searchInput.select();
  }

  async function runSearch(query: string) {
    const token = ++searchToken;
    searchQuery = query.trim();
    searchHits = [];
    activeHitIdx = -1;

    pageElements.forEach((wrapper) => {
      const layer = wrapper.querySelector<HTMLElement>('.textLayer');
      if (layer) highlightMatchesInLayer(layer, searchQuery);
    });

    if (!searchQuery) {
      searchCount.textContent = '';
      return;
    }

    searchCount.textContent = 'Searching…';
    const q = searchQuery.toLowerCase();

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      if (disposed || token !== searchToken) return;
      let text = pageTextCache.get(pageNum);
      if (text === undefined) {
        const page = await pdf.getPage(pageNum);
        const content = await page.getTextContent();
        text = content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
        pageTextCache.set(pageNum, text);
      }

      const lower = text.toLowerCase();
      let pos = lower.indexOf(q);
      while (pos !== -1) {
        searchHits.push({ pageNumber: pageNum, snippet: text.slice(pos, pos + q.length) });
        pos = lower.indexOf(q, pos + q.length);
      }
    }

    if (token !== searchToken) return;
    if (searchHits.length > 0) {
      activeHitIdx = 0;
      searchCount.textContent = `1 / ${searchHits.length}`;
      jumpToPage(searchHits[0].pageNumber);
    } else {
      searchCount.textContent = '0 matches';
    }
  }

  function stepHit(delta: number) {
    if (searchHits.length === 0) return;
    activeHitIdx = (activeHitIdx + delta + searchHits.length) % searchHits.length;
    searchCount.textContent = `${activeHitIdx + 1} / ${searchHits.length}`;
    jumpToPage(searchHits[activeHitIdx].pageNumber);
  }

  let searchTimer: number | undefined;
  searchInput.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => void runSearch(searchInput.value), 160);
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') stepHit(e.shiftKey ? -1 : 1);
    if (e.key === 'Escape') {
      searchBar.classList.add('dp-hidden');
      void runSearch('');
    }
  });
  searchBar.querySelector('[data-action="prev-hit"]')?.addEventListener('click', () => stepHit(-1));
  searchBar.querySelector('[data-action="next-hit"]')?.addEventListener('click', () => stepHit(1));
  searchBar.querySelector('[data-action="close-search"]')?.addEventListener('click', () => {
    searchBar.classList.add('dp-hidden');
    void runSearch('');
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      openSearch();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  buildLazyPagePlaceholders();
  buildLazyThumbnails();

  return () => {
    disposed = true;
    renderGeneration++;
    window.clearTimeout(searchTimer);
    cancelActiveTasks();
    pageObserver?.disconnect();
    thumbObserver?.disconnect();
    window.removeEventListener('keydown', onKeyDown);
    exportMenu.dispose();
    void pdf.destroy();
  };
}

function highlightMatchesInLayer(layer: HTMLElement, query: string) {
  const q = query.trim().toLowerCase();
  const spans = layer.querySelectorAll<HTMLSpanElement>('span');
  spans.forEach((span) => {
    const match = Boolean(q) && (span.textContent ?? '').toLowerCase().includes(q);
    span.classList.toggle('dp-pdf-hit', match);
  });
}

function makeBtn(label: string, onClick: () => void, title?: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dp-btn';
  btn.textContent = label;
  if (title) btn.title = title;
  btn.addEventListener('click', onClick);
  return btn;
}
