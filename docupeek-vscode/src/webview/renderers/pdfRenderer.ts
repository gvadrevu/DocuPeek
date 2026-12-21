import * as pdfjsLib from 'pdfjs-dist';
import type { RendererContext } from './markdownRenderer';

export type PdfSource = { url: string } | { data: Uint8Array };

interface SearchHit {
  pageNumber: number;
  snippet: string;
}

export async function renderPdf(
  ctx: RendererContext,
  source: PdfSource,
  workerSrc: string
): Promise<() => void> {
  const { container, controls } = ctx;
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

  // Build layout: Thumbnail sidebar + scrollable page stage + optional search bar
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
    <span class="dp-search-count">0 matches</span>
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
    findBtn
  );

  const pageElements = new Map<number, HTMLElement>();
  const thumbElements = new Map<number, HTMLElement>();
  const pageTextCache = new Map<number, string>();

  async function renderAllPages() {
    stage.innerHTML = '';
    pageElements.clear();
    zoomLabel.textContent = `${Math.round(scale * 100)}%`;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      if (disposed) return;
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale });

      const wrapper = document.createElement('section');
      wrapper.className = 'dp-pdf-page';
      wrapper.dataset.page = String(pageNum);
      wrapper.style.width = `${viewport.width}px`;
      wrapper.style.height = `${viewport.height}px`;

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
      stage.appendChild(wrapper);
      pageElements.set(pageNum, wrapper);

      const ctx2d = canvas.getContext('2d');
      if (ctx2d) {
        await page.render({
          canvasContext: ctx2d,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        }).promise;
      }

      // Selectable text layer
      const textContent = await page.getTextContent();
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
    }
  }

  async function renderThumbnails() {
    thumbSidebar.innerHTML = '';
    thumbElements.clear();
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      if (disposed) return;
      const page = await pdf.getPage(pageNum);
      const vp = page.getViewport({ scale: 0.22 });

      const item = document.createElement('button');
      item.type = 'button';
      item.className = pageNum === currentPage ? 'dp-thumb dp-active' : 'dp-thumb';
      item.addEventListener('click', () => jumpToPage(pageNum));

      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const label = document.createElement('span');
      label.textContent = String(pageNum);

      item.append(canvas, label);
      thumbSidebar.appendChild(item);
      thumbElements.set(pageNum, item);

      const ctx2d = canvas.getContext('2d');
      if (ctx2d) {
        await page.render({ canvasContext: ctx2d, viewport: vp }).promise;
      }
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
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function setScale(next: number) {
    const clamped = Math.max(0.4, Math.min(3.5, Math.round(next * 100) / 100));
    if (clamped === scale) return;
    scale = clamped;
    await renderAllPages();
    jumpToPage(currentPage);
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

  // Track visible page on scroll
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

  // Search bar logic
  const searchInput = searchBar.querySelector<HTMLInputElement>('input')!;
  const searchCount = searchBar.querySelector<HTMLElement>('.dp-search-count')!;

  function openSearch() {
    searchBar.classList.remove('dp-hidden');
    searchInput.focus();
    searchInput.select();
  }

  function runSearch(query: string) {
    searchQuery = query.trim();
    searchHits = [];
    activeHitIdx = -1;

    pageElements.forEach((wrapper, pageNum) => {
      const layer = wrapper.querySelector<HTMLElement>('.textLayer');
      if (layer) highlightMatchesInLayer(layer, searchQuery);
      if (searchQuery) {
        const text = (pageTextCache.get(pageNum) ?? '').toLowerCase();
        const q = searchQuery.toLowerCase();
        let pos = text.indexOf(q);
        while (pos !== -1) {
          searchHits.push({ pageNumber: pageNum, snippet: text.slice(pos, pos + q.length) });
          pos = text.indexOf(q, pos + q.length);
        }
      }
    });

    if (searchHits.length > 0) {
      activeHitIdx = 0;
      searchCount.textContent = `1 / ${searchHits.length}`;
      jumpToPage(searchHits[0].pageNumber);
    } else {
      searchCount.textContent = searchQuery ? '0 matches' : '';
    }
  }

  function stepHit(delta: number) {
    if (searchHits.length === 0) return;
    activeHitIdx = (activeHitIdx + delta + searchHits.length) % searchHits.length;
    searchCount.textContent = `${activeHitIdx + 1} / ${searchHits.length}`;
    jumpToPage(searchHits[activeHitIdx].pageNumber);
  }

  searchInput.addEventListener('input', () => runSearch(searchInput.value));
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') stepHit(e.shiftKey ? -1 : 1);
    if (e.key === 'Escape') {
      searchBar.classList.add('dp-hidden');
      runSearch('');
    }
  });
  searchBar.querySelector('[data-action="prev-hit"]')?.addEventListener('click', () => stepHit(-1));
  searchBar.querySelector('[data-action="next-hit"]')?.addEventListener('click', () => stepHit(1));
  searchBar.querySelector('[data-action="close-search"]')?.addEventListener('click', () => {
    searchBar.classList.add('dp-hidden');
    runSearch('');
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      openSearch();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  await renderAllPages();
  void renderThumbnails();

  return () => {
    disposed = true;
    window.removeEventListener('keydown', onKeyDown);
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
