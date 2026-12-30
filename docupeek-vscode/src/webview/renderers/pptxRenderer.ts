import JSZip from 'jszip';
import type { RendererContext } from './markdownRenderer';
import {
  buildStandalonePrintHtml,
  createExportMenu,
  escapeHtmlText,
  stripExtension,
} from '../utils/exportMenu';

interface SlideTransform {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  rotDeg?: number;
}

interface TextRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  sizePt?: number;
  color?: string;
  fontFamily?: string;
  isBreak?: boolean;
}

interface SlideParagraph {
  align: string;
  bulletChar?: string;
  numbered?: boolean;
  level: number;
  runs: TextRun[];
}

interface SlideElement {
  kind: 'text' | 'image' | 'table' | 'shape';
  transform?: SlideTransform;
  bgCss?: string;
  borderCss?: string;
  borderRadius?: string;
  valign?: 'flex-start' | 'center' | 'flex-end';
  paragraphs?: SlideParagraph[];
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

type ThemeMap = Map<string, string>;

const EMU_DEFAULT_CX = 9144000; // 10 in
const EMU_DEFAULT_CY = 6858000; // 7.5 in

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

function getDirectChildByLocalName(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.children.length; i++) {
    if (parent.children[i].localName === localName) return parent.children[i];
  }
  return null;
}

function adjustLuminance(hex: string, lumMod?: number, lumOff?: number): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return hex;
  let r = parseInt(clean.slice(0, 2), 16) / 255;
  let g = parseInt(clean.slice(2, 4), 16) / 255;
  let b = parseInt(clean.slice(4, 6), 16) / 255;

  const mod = lumMod !== undefined && Number.isFinite(lumMod) ? lumMod / 100000 : 1;
  const off = lumOff !== undefined && Number.isFinite(lumOff) ? lumOff / 100000 : 0;

  r = Math.max(0, Math.min(1, r * mod + off));
  g = Math.max(0, Math.min(1, g * mod + off));
  b = Math.max(0, Math.min(1, b * mod + off));

  const toHex = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function parseColor(node: Element | null, theme: ThemeMap): string | undefined {
  if (!node) return undefined;

  const srgb = getFirstByLocalName(node, 'srgbClr');
  if (srgb) {
    const val = srgb.getAttribute('val');
    if (val && /^[0-9a-fA-F]{6}$/.test(val)) {
      const lumMod = getFirstByLocalName(srgb, 'lumMod')?.getAttribute('val');
      const lumOff = getFirstByLocalName(srgb, 'lumOff')?.getAttribute('val');
      return adjustLuminance(
        `#${val}`,
        lumMod ? Number(lumMod) : undefined,
        lumOff ? Number(lumOff) : undefined
      );
    }
  }

  const scheme = getFirstByLocalName(node, 'schemeClr');
  if (scheme) {
    const key = scheme.getAttribute('val') ?? '';
    const base = theme.get(key);
    if (base) {
      const lumMod = getFirstByLocalName(scheme, 'lumMod')?.getAttribute('val');
      const lumOff = getFirstByLocalName(scheme, 'lumOff')?.getAttribute('val');
      return adjustLuminance(
        base,
        lumMod ? Number(lumMod) : undefined,
        lumOff ? Number(lumOff) : undefined
      );
    }
  }

  const sysClr = getFirstByLocalName(node, 'sysClr');
  const lastClr = sysClr?.getAttribute('lastClr');
  if (lastClr && /^[0-9a-fA-F]{6}$/.test(lastClr)) {
    return `#${lastClr}`;
  }

  return undefined;
}

function parseFillCss(spPr: Element | null, theme: ThemeMap): string | undefined {
  if (!spPr) return undefined;
  if (getDirectChildByLocalName(spPr, 'noFill')) return undefined;

  const solid = getDirectChildByLocalName(spPr, 'solidFill');
  if (solid) {
    return parseColor(solid, theme);
  }

  const grad = getDirectChildByLocalName(spPr, 'gradFill');
  if (grad) {
    const stops = getElementsByLocalName(grad, 'gs')
      .map((gs) => {
        const pos = Number(gs.getAttribute('pos') ?? 0) / 1000;
        const color = parseColor(gs, theme);
        return color ? `${color} ${pos.toFixed(0)}%` : null;
      })
      .filter((s): s is string => Boolean(s));
    if (stops.length >= 2) {
      const lin = getFirstByLocalName(grad, 'lin');
      const ang = lin?.getAttribute('ang') ? Number(lin.getAttribute('ang')) / 60000 : 180;
      return `linear-gradient(${ang}deg, ${stops.join(', ')})`;
    }
  }
  return undefined;
}

function parseBorderCss(spPr: Element | null, theme: ThemeMap): string | undefined {
  if (!spPr) return undefined;
  const ln = getDirectChildByLocalName(spPr, 'ln');
  if (!ln || getDirectChildByLocalName(ln, 'noFill')) return undefined;
  const wEmu = Number(ln.getAttribute('w') ?? 12700);
  const wPx = Math.max(1, Math.min(8, wEmu / 12700));
  const color = parseColor(ln, theme) ?? '#94a3b8';
  return `${wPx.toFixed(1)}px solid ${color}`;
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

  const rotRaw = xfrm.getAttribute('rot');
  const rotDeg = rotRaw ? Number(rotRaw) / 60000 : undefined;

  return {
    xPct: (x / slideW) * 100,
    yPct: (y / slideH) * 100,
    wPct: (cx / slideW) * 100,
    hPct: (cy / slideH) * 100,
    rotDeg: rotDeg && Math.abs(rotDeg) > 0.5 ? rotDeg : undefined,
  };
}

function resolveRelTarget(basePath: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const baseParts = basePath.split('/').slice(0, -1);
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

async function loadThemeColors(zip: JSZip): Promise<ThemeMap> {
  const theme: ThemeMap = new Map([
    ['dk1', '#111827'],
    ['lt1', '#ffffff'],
    ['dk2', '#1e293b'],
    ['lt2', '#f1f5f9'],
    ['tx1', '#111827'],
    ['bg1', '#ffffff'],
    ['tx2', '#334155'],
    ['bg2', '#f8fafc'],
    ['accent1', '#0284c7'],
    ['accent2', '#0ea5e9'],
    ['accent3', '#10b981'],
    ['accent4', '#f59e0b'],
    ['accent5', '#6366f1'],
    ['accent6', '#ec4899'],
    ['hlink', '#2563eb'],
    ['folHlink', '#7c3aed'],
  ]);

  const themeFile = Object.keys(zip.files).find((p) => /^ppt\/theme\/theme\d+\.xml$/.test(p));
  if (!themeFile) return theme;

  const doc = parseXml(await zip.file(themeFile)!.async('string'));
  const clrScheme = getFirstByLocalName(doc, 'clrScheme');
  if (!clrScheme) return theme;

  for (let i = 0; i < clrScheme.children.length; i++) {
    const child = clrScheme.children[i];
    const name = child.localName;
    const color =
      getFirstByLocalName(child, 'srgbClr')?.getAttribute('val') ??
      getFirstByLocalName(child, 'sysClr')?.getAttribute('lastClr');
    if (color && /^[0-9a-fA-F]{6}$/.test(color)) {
      theme.set(name, `#${color}`);
    }
  }

  // Standard OOXML aliases
  if (theme.has('dk1')) theme.set('tx1', theme.get('dk1')!);
  if (theme.has('lt1')) theme.set('bg1', theme.get('lt1')!);
  if (theme.has('dk2')) theme.set('tx2', theme.get('dk2')!);
  if (theme.has('lt2')) theme.set('bg2', theme.get('lt2')!);
  return theme;
}

async function readBackgroundFromXml(
  doc: Document,
  theme: ThemeMap
): Promise<string | undefined> {
  const bg = getFirstByLocalName(doc, 'bg');
  if (!bg) return undefined;
  const bgPr = getFirstByLocalName(bg, 'bgPr');
  if (bgPr) {
    return parseFillCss(bgPr, theme) ?? parseColor(bgPr, theme);
  }
  return parseColor(bg, theme);
}

export async function renderPptx(
  ctx: RendererContext,
  data: Uint8Array,
  fileName = 'presentation.pptx'
): Promise<() => void> {
  const { container, controls, postToHost } = ctx;

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Unable to read PowerPoint archive: ${msg}`);
  }

  const theme = await loadThemeColors(zip);

  // Slide dimensions from ppt/presentation.xml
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

    const relsPath = slidePath.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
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

    // Resolve background with fallback to slideLayout -> slideMaster
    let background = await readBackgroundFromXml(slideDoc, theme);
    if (!background) {
      for (const rel of relMap.values()) {
        if (rel.type.includes('slideLayout')) {
          const layoutFile = zip.file(rel.target);
          if (layoutFile) {
            const layoutDoc = parseXml(await layoutFile.async('string'));
            background = await readBackgroundFromXml(layoutDoc, theme);
            if (!background) {
              const layoutRelsPath = rel.target.replace(
                'ppt/slideLayouts/',
                'ppt/slideLayouts/_rels/'
              ) + '.rels';
              const lrFile = zip.file(layoutRelsPath);
              if (lrFile) {
                const lrDoc = parseXml(await lrFile.async('string'));
                for (const lr of getElementsByLocalName(lrDoc, 'Relationship')) {
                  if ((lr.getAttribute('Type') ?? '').includes('slideMaster')) {
                    const mTarget = resolveRelTarget(rel.target, lr.getAttribute('Target') ?? '');
                    const mFile = zip.file(mTarget);
                    if (mFile) {
                      const mDoc = parseXml(await mFile.async('string'));
                      background = await readBackgroundFromXml(mDoc, theme);
                    }
                    break;
                  }
                }
              }
            }
          }
          break;
        }
      }
    }

    const elements: SlideElement[] = [];
    let slideTitle = `Slide ${i + 1}`;

    // Parse shapes (text boxes, styled rectangles, rounded shapes, lists)
    for (const sp of getElementsByLocalName(slideDoc, 'sp')) {
      const transform = extractTransform(sp, slideW, slideH);
      const spPr = getDirectChildByLocalName(sp, 'spPr');
      const bgCss = parseFillCss(spPr, theme);
      const borderCss = parseBorderCss(spPr, theme);
      const prstGeom = spPr ? getFirstByLocalName(spPr, 'prstGeom')?.getAttribute('prst') : null;
      const borderRadius =
        prstGeom === 'roundRect'
          ? '10px'
          : prstGeom === 'ellipse'
            ? '50%'
            : undefined;

      const txBody = getDirectChildByLocalName(sp, 'txBody');
      if (!txBody) {
        if (bgCss || borderCss) {
          elements.push({ kind: 'shape', transform, bgCss, borderCss, borderRadius });
        }
        continue;
      }

      const bodyPr = getDirectChildByLocalName(txBody, 'bodyPr');
      const anchor = bodyPr?.getAttribute('anchor');
      const valign: SlideElement['valign'] =
        anchor === 'ctr' ? 'center' : anchor === 'b' ? 'flex-end' : 'flex-start';

      const paragraphs: SlideParagraph[] = [];
      for (const p of getElementsByLocalName(txBody, 'p')) {
        const pPr = getDirectChildByLocalName(p, 'pPr');
        const algn = pPr?.getAttribute('algn') ?? 'l';
        const align =
          algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'just' ? 'justify' : 'left';
        const level = Number(pPr?.getAttribute('lvl') ?? 0) || 0;

        let bulletChar: string | undefined;
        let numbered = false;
        if (pPr && !getDirectChildByLocalName(pPr, 'buNone')) {
          const buCharEl = getDirectChildByLocalName(pPr, 'buChar');
          const buAutoEl = getDirectChildByLocalName(pPr, 'buAutoNum');
          if (buCharEl) {
            bulletChar = buCharEl.getAttribute('char') ?? '•';
          } else if (buAutoEl) {
            numbered = true;
          }
        }

        const runs: TextRun[] = [];
        for (let ci = 0; ci < p.children.length; ci++) {
          const child = p.children[ci];
          if (child.localName === 'br') {
            runs.push({ text: '', bold: false, italic: false, underline: false, strike: false, isBreak: true });
            continue;
          }
          if (child.localName !== 'r' && child.localName !== 'fld') continue;
          const t = getFirstByLocalName(child, 't');
          if (!t?.textContent) continue;
          const rPr = getDirectChildByLocalName(child, 'rPr');
          const szAttr = Number(rPr?.getAttribute('sz'));
          const latin = rPr ? getFirstByLocalName(rPr, 'latin')?.getAttribute('typeface') : undefined;
          const uAttr = rPr?.getAttribute('u');
          const strikeAttr = rPr?.getAttribute('strike');

          runs.push({
            text: t.textContent,
            bold: rPr?.getAttribute('b') === '1',
            italic: rPr?.getAttribute('i') === '1',
            underline: Boolean(uAttr && uAttr !== 'none'),
            strike: Boolean(strikeAttr && strikeAttr !== 'noStrike'),
            sizePt: Number.isFinite(szAttr) && szAttr > 0 ? szAttr / 100 : undefined,
            color: rPr ? parseColor(getDirectChildByLocalName(rPr, 'solidFill'), theme) : undefined,
            fontFamily: latin && !latin.startsWith('+') ? latin : undefined,
          });
        }

        if (runs.length > 0) {
          paragraphs.push({ align, bulletChar, numbered, level, runs });
        }
      }

      if (paragraphs.length > 0) {
        if (slideTitle === `Slide ${i + 1}`) {
          const candidate = paragraphs[0].runs.map((r) => r.text).join('').trim();
          if (candidate) slideTitle = candidate.slice(0, 60);
        }
        elements.push({
          kind: 'text',
          transform,
          bgCss,
          borderCss,
          borderRadius,
          valign,
          paragraphs,
        });
      } else if (bgCss || borderCss) {
        elements.push({ kind: 'shape', transform, bgCss, borderCss, borderRadius });
      }
    }

    // Embedded pictures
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

    // Tables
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

    // Speaker notes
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
  notesDrawer.innerHTML =
    '<div class="dp-sidebar-header">Speaker Notes</div><div class="dp-notes-body"></div>';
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
        if (el.transform.rotDeg) {
          box.style.transform = `rotate(${el.transform.rotDeg}deg)`;
        }
      }
      if (el.bgCss) box.style.background = el.bgCss;
      if (el.borderCss) box.style.border = el.borderCss;
      if (el.borderRadius) box.style.borderRadius = el.borderRadius;

      if (el.kind === 'text' && el.paragraphs) {
        box.style.display = 'flex';
        box.style.flexDirection = 'column';
        box.style.justifyContent = el.valign ?? 'flex-start';

        let listCounter = 0;
        for (const p of el.paragraphs) {
          const pEl = document.createElement('p');
          pEl.style.textAlign = p.align;
          if (p.level > 0) {
            pEl.style.paddingLeft = isThumb ? `${p.level * 4}px` : `${p.level * 18}px`;
          }

          if (p.bulletChar) {
            const b = document.createElement('span');
            b.textContent = `${p.bulletChar} `;
            b.style.marginRight = isThumb ? '1px' : '4px';
            pEl.appendChild(b);
            listCounter = 0;
          } else if (p.numbered) {
            listCounter++;
            const n = document.createElement('span');
            n.textContent = `${listCounter}. `;
            n.style.marginRight = isThumb ? '1px' : '4px';
            pEl.appendChild(n);
          } else {
            listCounter = 0;
          }

          for (const run of p.runs) {
            if (run.isBreak) {
              pEl.appendChild(document.createElement('br'));
              continue;
            }
            const span = document.createElement('span');
            span.textContent = run.text;
            if (run.bold) span.style.fontWeight = '700';
            if (run.italic) span.style.fontStyle = 'italic';
            if (run.underline || run.strike) {
              span.style.textDecoration = [
                run.underline ? 'underline' : '',
                run.strike ? 'line-through' : '',
              ]
                .filter(Boolean)
                .join(' ');
            }
            if (run.color) span.style.color = run.color;
            if (run.fontFamily) span.style.fontFamily = `"${run.fontFamily}", sans-serif`;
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
  const buildSlidesHtml = (autoPrint: boolean) => {
    const sections = slides
      .map((slide, idx) => {
        const temp = document.createElement('div');
        temp.className = 'dp-export-slide';
        temp.style.aspectRatio = String(aspectRatio);
        populateSlideDom(temp, slide, false);
        const notesHtml = slide.notes
          ? `<div class="dp-export-notes"><strong>Speaker Notes:</strong> ${escapeHtmlText(slide.notes)}</div>`
          : '';
        return `<section class="dp-export-slide-card">
          <div class="dp-export-slide-header">Slide ${idx + 1} — ${escapeHtmlText(slide.title)}</div>
          ${temp.outerHTML}
          ${notesHtml}
        </section>`;
      })
      .join('\n');

    return buildStandalonePrintHtml({
      title: fileName,
      bodyHtml: `<main class="dp-slides-export">${sections}</main>`,
      extraCss: `
        @page { size: landscape; margin: 12mm; }
        .dp-slides-export { max-width: 960px; margin: 24px auto; display: flex; flex-direction: column; gap: 24px; padding: 0 16px; }
        .dp-export-slide-card { background: #fff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 14px; page-break-inside: avoid; page-break-after: always; }
        .dp-export-slide-card:last-child { page-break-after: auto; }
        .dp-export-slide-header { font-size: 12px; font-weight: 700; color: #475569; margin-bottom: 8px; }
        .dp-export-slide { position: relative; width: 100%; overflow: hidden; border: 1px solid #e2e8f0; border-radius: 3px; }
        .dp-slide-el { position: absolute; overflow: hidden; padding: 2px 4px; }
        .dp-slide-text p { margin: 0 0 0.25em; line-height: 1.25; }
        .dp-slide-image img { width: 100%; height: 100%; object-fit: contain; }
        .dp-slide-table { border-collapse: collapse; width: 100%; height: 100%; font-size: 12px; }
        .dp-slide-table th, .dp-slide-table td { border: 1px solid #cbd5e1; padding: 4px 6px; }
        .dp-slide-table th { background: #f1f5f9; font-weight: 700; }
        .dp-export-notes { margin-top: 10px; padding: 8px 10px; background: #f8fafc; border-left: 3px solid #0284c7; font-size: 12px; white-space: pre-wrap; color: #334155; }
      `,
      autoPrint,
    });
  };

  const printBtn = makeBtn('Print', () => {
    postToHost({
      type: 'printHtml',
      title: fileName,
      html: buildSlidesHtml(true),
    });
  });
  printBtn.title = 'Open printable slide handout in your browser';

  const exportMenu = createExportMenu([
    {
      label: 'Slides Handout',
      hint: '.html',
      onSelect: () => {
        postToHost({
          type: 'saveExport',
          defaultFileName: `${stripExtension(fileName)}-handout.html`,
          content: buildSlidesHtml(false),
          mimeLabel: 'HTML Files',
          extension: 'html',
        });
      },
    },
    {
      label: 'Speaker Notes',
      hint: '.md',
      onSelect: () => {
        const md = [
          `# ${stripExtension(fileName)} — Speaker Notes`,
          '',
          ...slides.map(
            (s, i) => `## Slide ${i + 1}: ${s.title}\n\n${s.notes || '_No speaker notes._'}\n`
          ),
        ].join('\n');
        postToHost({
          type: 'saveExport',
          defaultFileName: `${stripExtension(fileName)}-notes.md`,
          content: md,
          mimeLabel: 'Markdown Files',
          extension: 'md',
        });
      },
    },
  ]);

  controls.append(prevBtn, counterEl, nextBtn, notesBtn, presentBtn, printBtn, exportMenu.button);

  // Thumbnails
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
    exportMenu.dispose();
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
