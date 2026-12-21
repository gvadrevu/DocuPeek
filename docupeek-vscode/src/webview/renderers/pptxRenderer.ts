import JSZip from 'jszip';
import type { RendererContext } from './markdownRenderer';

interface SlideTransform {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

interface SlideElement {
  kind: 'text' | 'image' | 'table';
  transform?: SlideTransform;
  bgColor?: string;
  paragraphs?: Array<{
    align: string;
    runs: Array<{ text: string; bold: boolean; italic: boolean; sizePt?: number; color?: string }>;
  }>;
  imageSrc?: string;
  rows?: string[][];
}

interface ParsedSlide {
  index: number;
  title: string;
  background?: string;
  elements: SlideElement[];
  notes: string;
}

const EMU_DEFAULT_CX = 9144000; // 10 inches (4:3 default)
const EMU_DEFAULT_CY = 6858000; // 7.5 inches

function parseXml(xmlString: string): Document {
  return new DOMParser().parseFromString(xmlString, 'application/xml');
}

function getElementsByLocalName(parent: Element | Document, localName: string): Element[] {
  const result: Element[] = [];
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    if (all[i].localName === localName) {
      result.push(all[i]);
    }
  }
  return result;
}

function getFirstByLocalName(parent: Element | Document, localName: string): Element | null {
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    if (all[i].localName === localName) return all[i];
  }
  return null;
}

function parseColor(node: Element | null): string | undefined {
  if (!node) return undefined;
  const srgb = getFirstByLocalName(node, 'srgbClr');
  const val = srgb?.getAttribute('val');
  if (val && /^[0-9a-fA-F]{6}$/.test(val)) {
    return `#${val}`;
  }
  return undefined;
}

function extractTransform(sp: Element, slideW: number, slideH: number): SlideTransform | undefined {
  const xfrm = getFirstByLocalName(sp, 'xfrm');
  if (!xfrm) return undefined;
  const off = getFirstByLocalName(xfrm, 'off');
  const ext = getFirstByLocalName(xfrm, 'ext');
  if (!off || !ext) return undefined;

  const x = Number(off.getAttribute('x') ?? 0);
  const y = Number(off.getAttribute('y') ?? 0);
  const cx = Number(ext.getAttribute('cx') ?? 0);
  const cy = Number(ext.getAttribute('cy') ?? 0);
  if (!Number.isFinite(cx) || cx <= 0 || !Number.isFinite(cy) || cy <= 0) return undefined;

  return {
    xPct: (x / slideW) * 100,
    yPct: (y / slideH) * 100,
    wPct: (cx / slideW) * 100,
    hPct: (cy / slideH) * 100,
  };
}

function resolveRelTarget(slidePath: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const baseParts = slidePath.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (part === '..') baseParts.pop();
    else if (part && part !== '.') baseParts.push(part);
  }
  return baseParts.join('/');
}

function guessMime(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

export async function renderPptx(
  ctx: RendererContext,
  data: Uint8Array
): Promise<() => void> {
  const { container, controls } = ctx;

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Unable to read PowerPoint archive: ${msg}`);
  }

  // Determine slide dimensions from ppt/presentation.xml
  let slideW = EMU_DEFAULT_CX;
  let slideH = EMU_DEFAULT_CY;
  const presFile = zip.file('ppt/presentation.xml');
  if (presFile) {
    const presDoc = parseXml(await presFile.async('string'));
    const sldSz = getFirstByLocalName(presDoc, 'sldSz');
    const cx = Number(sldSz?.getAttribute('cx'));
    const cy = Number(sldSz?.getAttribute('cy'));
    if (Number.isFinite(cx) && cx > 0 && Number.isFinite(cy) && cy > 0) {
      slideW = cx;
      slideH = cy;
    }
  }

  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/)?.[1] ?? 0);
      const nb = Number(b.match(/slide(\d+)\.xml/)?.[1] ?? 0);
      return na - nb;
    });

  if (slidePaths.length === 0) {
    throw new Error('No slides found in this .pptx presentation.');
  }

  const mediaCache = new Map<string, string>();
  const getMediaDataUrl = async (mediaPath: string): Promise<string | undefined> => {
    if (mediaCache.has(mediaPath)) return mediaCache.get(mediaPath);
    const f = zip.file(mediaPath);
    if (!f) return undefined;
    const base64 = await f.async('base64');
    const url = `data:${guessMime(mediaPath)};base64,${base64}`;
    mediaCache.set(mediaPath, url);
    return url;
  };

  const slides: ParsedSlide[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i];
    const slideXml = await zip.file(slidePath)!.async('string');
    const slideDoc = parseXml(slideXml);

    // Load relationships for embedded media & speaker notes
    const relsPath = slidePath.replace(
      'ppt/slides/',
      'ppt/slides/_rels/'
    ) + '.rels';
    const relMap = new Map<string, { target: string; type: string }>();
    const relsFile = zip.file(relsPath);
    if (relsFile) {
      const relsDoc = parseXml(await relsFile.async('string'));
      for (const rel of getElementsByLocalName(relsDoc, 'Relationship')) {
        const id = rel.getAttribute('Id');
        const target = rel.getAttribute('Target');
        const type = rel.getAttribute('Type') ?? '';
        if (id && target) {
          relMap.set(id, { target: resolveRelTarget(slidePath, target), type });
        }
      }
    }

    // Background solid fill
    const bgNode = getFirstByLocalName(slideDoc, 'bg');
    const background = parseColor(bgNode);

    const elements: SlideElement[] = [];
    let slideTitle = `Slide ${i + 1}`;

    // Parse shapes (text boxes & title/content placeholders)
    for (const sp of getElementsByLocalName(slideDoc, 'sp')) {
      const transform = extractTransform(sp, slideW, slideH);
      const spPr = getFirstByLocalName(sp, 'spPr');
      const bgFill = spPr ? parseColor(getFirstByLocalName(spPr, 'solidFill')) : undefined;
      const txBody = getFirstByLocalName(sp, 'txBody');
      if (!txBody) continue;

      const paragraphs: NonNullable<SlideElement['paragraphs']> = [];
      for (const p of getElementsByLocalName(txBody, 'p')) {
        const pPr = getFirstByLocalName(p, 'pPr');
        const algn = pPr?.getAttribute('algn') ?? 'l';
        const align =
          algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'just' ? 'justify' : 'left';

        const runs: NonNullable<SlideElement['paragraphs']>[number]['runs'] = [];
        for (const r of getElementsByLocalName(p, 'r')) {
          const t = getFirstByLocalName(r, 't');
          if (!t?.textContent) continue;
          const rPr = getFirstByLocalName(r, 'rPr');
          const szAttr = Number(rPr?.getAttribute('sz'));
          runs.push({
            text: t.textContent,
            bold: rPr?.getAttribute('b') === '1',
            italic: rPr?.getAttribute('i') === '1',
            sizePt: Number.isFinite(szAttr) && szAttr > 0 ? szAttr / 100 : undefined,
            color: rPr ? parseColor(getFirstByLocalName(rPr, 'solidFill')) : undefined,
          });
        }
        if (runs.length > 0) {
          paragraphs.push({ align, runs });
        }
      }

      if (paragraphs.length > 0) {
        if (slideTitle === `Slide ${i + 1}`) {
          const candidate = paragraphs[0].runs.map((r) => r.text).join('').trim();
          if (candidate) slideTitle = candidate.slice(0, 60);
        }
        elements.push({ kind: 'text', transform, bgColor: bgFill, paragraphs });
      }
    }

    // Parse embedded pictures
    for (const pic of getElementsByLocalName(slideDoc, 'pic')) {
      const blip = getFirstByLocalName(pic, 'blip');
      const rId =
        blip?.getAttribute('r:embed') ??
        blip?.getAttributeNS(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
          'embed'
        );
      if (!rId) continue;
      const rel = relMap.get(rId);
      if (!rel) continue;
      const imageSrc = await getMediaDataUrl(rel.target);
      if (!imageSrc) continue;
      elements.push({
        kind: 'image',
        transform: extractTransform(pic, slideW, slideH),
        imageSrc,
      });
    }

    // Parse tables
    for (const tbl of getElementsByLocalName(slideDoc, 'tbl')) {
      const rows: string[][] = [];
      for (const tr of getElementsByLocalName(tbl, 'tr')) {
        const row: string[] = [];
        for (const tc of getElementsByLocalName(tr, 'tc')) {
          const texts = getElementsByLocalName(tc, 't').map((n) => n.textContent ?? '');
          row.push(texts.join(''));
        }
        rows.push(row);
      }
      if (rows.length > 0) {
        const frame = tbl.closest('graphicFrame') ?? tbl;
        elements.push({
          kind: 'table',
          transform: extractTransform(frame, slideW, slideH),
          rows,
        });
      }
    }

    // Parse speaker notes if linked
    let notes = '';
    for (const rel of relMap.values()) {
      if (rel.type.includes('notesSlide')) {
        const notesFile = zip.file(rel.target);
        if (notesFile) {
          const notesDoc = parseXml(await notesFile.async('string'));
          const noteLines = getElementsByLocalName(notesDoc, 'p')
            .map((p) =>
              getElementsByLocalName(p, 't')
                .map((t) => t.textContent ?? '')
                .join('')
                .trim()
            )
            .filter(Boolean);
          notes = noteLines.join('\n\n');
        }
        break;
      }
    }

    slides.push({ index: i, title: slideTitle, background, elements, notes });
  }

  // UI construction
  let currentSlide = 0;
  let notesOpen = false;
  const aspectRatio = slideW / slideH;

  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'dp-pptx-layout';

  const thumbStrip = document.createElement('aside');
  thumbStrip.className = 'dp-pptx-thumbs';
  thumbStrip.setAttribute('aria-label', 'Slide thumbnails');

  const mainCol = document.createElement('div');
  mainCol.className = 'dp-pptx-main';

  const stageWrap = document.createElement('div');
  stageWrap.className = 'dp-pptx-stage-wrap';

  const stage = document.createElement('div');
  stage.className = 'dp-pptx-stage';
  stage.style.aspectRatio = String(aspectRatio);
  stageWrap.appendChild(stage);

  const notesDrawer = document.createElement('section');
  notesDrawer.className = 'dp-pptx-notes dp-hidden';
  notesDrawer.innerHTML = '<div class="dp-sidebar-header">Speaker Notes</div><div class="dp-notes-body"></div>';
  const notesBody = notesDrawer.querySelector<HTMLElement>('.dp-notes-body')!;

  mainCol.append(stageWrap, notesDrawer);
  root.append(thumbStrip, mainCol);
  container.appendChild(root);

  function populateSlideDom(target: HTMLElement, slide: ParsedSlide, isThumb: boolean) {
    target.innerHTML = '';
    target.style.background = slide.background || '#ffffff';
    target.style.color = '#1e293b';

    for (const el of slide.elements) {
      const box = document.createElement('div');
      box.className = `dp-slide-el dp-slide-${el.kind}`;
      if (el.transform) {
        box.style.left = `${el.transform.xPct}%`;
        box.style.top = `${el.transform.yPct}%`;
        box.style.width = `${el.transform.wPct}%`;
        box.style.height = `${el.transform.hPct}%`;
      }
      if (el.bgColor) box.style.backgroundColor = el.bgColor;

      if (el.kind === 'text' && el.paragraphs) {
        for (const p of el.paragraphs) {
          const pEl = document.createElement('p');
          pEl.style.textAlign = p.align;
          for (const run of p.runs) {
            const span = document.createElement('span');
            span.textContent = run.text;
            if (run.bold) span.style.fontWeight = '700';
            if (run.italic) span.style.fontStyle = 'italic';
            if (run.color) span.style.color = run.color;
            if (run.sizePt) {
              span.style.fontSize = isThumb
                ? `${Math.max(4, run.sizePt * 0.16)}px`
                : `${Math.max(10, Math.min(54, run.sizePt * 0.9))}px`;
            }
            pEl.appendChild(span);
          }
          box.appendChild(pEl);
        }
      } else if (el.kind === 'image' && el.imageSrc) {
        const img = document.createElement('img');
        img.src = el.imageSrc;
        img.alt = '';
        box.appendChild(img);
      } else if (el.kind === 'table' && el.rows) {
        const tbl = document.createElement('table');
        tbl.className = 'dp-slide-table';
        el.rows.forEach((row, rIdx) => {
          const tr = document.createElement('tr');
          row.forEach((cell) => {
            const cellEl = document.createElement(rIdx === 0 ? 'th' : 'td');
            cellEl.textContent = cell;
            tr.appendChild(cellEl);
          });
          tbl.appendChild(tr);
        });
        box.appendChild(tbl);
      }

      target.appendChild(box);
    }
  }

  // Toolbar controls
  controls.innerHTML = '';
  const prevBtn = makeBtn('‹ Prev', () => goTo(currentSlide - 1));
  const counterEl = document.createElement('span');
  counterEl.className = 'dp-readout';
  const nextBtn = makeBtn('Next ›', () => goTo(currentSlide + 1));
  const notesBtn = makeBtn('Notes', () => {
    notesOpen = !notesOpen;
    notesDrawer.classList.toggle('dp-hidden', !notesOpen);
    notesBtn.classList.toggle('dp-btn-active', notesOpen);
  });
  const presentBtn = makeBtn('Present', () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void stageWrap.requestFullscreen?.();
    }
  });
  controls.append(prevBtn, counterEl, nextBtn, notesBtn, presentBtn);

  // Build thumbnails
  const thumbBtns: HTMLButtonElement[] = [];
  slides.forEach((slide, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dp-pptx-thumb-btn';
    const preview = document.createElement('div');
    preview.className = 'dp-pptx-thumb-canvas';
    preview.style.aspectRatio = String(aspectRatio);
    populateSlideDom(preview, slide, true);
    const label = document.createElement('span');
    label.textContent = `${idx + 1}. ${slide.title}`;
    btn.append(preview, label);
    btn.addEventListener('click', () => goTo(idx));
    thumbStrip.appendChild(btn);
    thumbBtns.push(btn);
  });

  function goTo(index: number) {
    currentSlide = Math.max(0, Math.min(slides.length - 1, index));
    const slide = slides[currentSlide];
    populateSlideDom(stage, slide, false);
    counterEl.textContent = `${currentSlide + 1} / ${slides.length}`;
    notesBody.textContent = slide.notes || 'No speaker notes for this slide.';
    prevBtn.disabled = currentSlide === 0;
    nextBtn.disabled = currentSlide === slides.length - 1;
    thumbBtns.forEach((btn, idx) => btn.classList.toggle('dp-active', idx === currentSlide));
    thumbBtns[currentSlide]?.scrollIntoView({ block: 'nearest' });
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') goTo(currentSlide + 1);
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') goTo(currentSlide - 1);
    if (e.key === 'Home') goTo(0);
    if (e.key === 'End') goTo(slides.length - 1);
  };
  window.addEventListener('keydown', onKeyDown);

  goTo(0);

  return () => {
    window.removeEventListener('keydown', onKeyDown);
  };
}

function makeBtn(label: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dp-btn';
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}
