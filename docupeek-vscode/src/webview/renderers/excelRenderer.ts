import * as XLSX from 'xlsx';
import type { RendererContext } from './markdownRenderer';
import {
  buildStandalonePrintHtml,
  bytesToBase64 as encodeBytesBase64,
  createExportMenu,
  escapeHtmlText,
  stripExtension,
} from '../utils/exportMenu';

const ROW_HEIGHT = 30;
const OVERSCAN_ROWS = 12;

function colIndexToLetter(index: number): string {
  let result = '';
  let n = index;
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function renderExcel(
  ctx: RendererContext,
  data: Uint8Array,
  fileName: string
): () => void {
  const { container, controls, postToHost } = ctx;

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(data, { type: 'array', cellFormula: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Unable to parse spreadsheet: ${msg}`);
  }

  if (workbook.SheetNames.length === 0) {
    throw new Error('This workbook contains no sheets.');
  }

  const ext = (fileName.split('.').pop() ?? 'xlsx').toLowerCase();
  let activeSheetName = workbook.SheetNames[0];
  let filterQuery = '';
  let sortCol: number | null = null;
  let sortDir: 'asc' | 'desc' = 'asc';
  let selectedCell: { row: number; col: number; rawIdx: number } | null = null;
  let dirty = false;

  let headers: string[] = [];
  let rawRows: string[][] = [];
  let rowOriginalIndices: number[] = [];
  let filteredOrder: number[] = [];
  let activeWorksheet: XLSX.WorkSheet = workbook.Sheets[activeSheetName];

  // Layout
  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'dp-xlsx-layout';

  // Editable formula & value inspection bar
  const formulaBar = document.createElement('div');
  formulaBar.className = 'dp-xlsx-formula-bar';
  const cellRefEl = document.createElement('span');
  cellRefEl.className = 'dp-cell-ref';
  cellRefEl.textContent = 'A1';
  const fxEl = document.createElement('span');
  fxEl.className = 'dp-fx-label';
  fxEl.textContent = 'fx';
  const formulaInput = document.createElement('input');
  formulaInput.type = 'text';
  formulaInput.className = 'dp-formula-input';
  formulaInput.placeholder = 'Select a cell (or double-click any cell) to edit value or formula…';
  formulaInput.disabled = true;
  formulaBar.append(cellRefEl, fxEl, formulaInput);

  // Virtualized scroll container
  const scroller = document.createElement('div');
  scroller.className = 'dp-xlsx-scroller';

  const table = document.createElement('table');
  table.className = 'dp-xlsx-table';
  const thead = document.createElement('thead');
  const tbody = document.createElement('tbody');
  table.append(thead, tbody);
  scroller.appendChild(table);

  // Sheet tabs footer
  const sheetTabs = document.createElement('footer');
  sheetTabs.className = 'dp-xlsx-tabs';
  sheetTabs.setAttribute('role', 'tablist');

  const metaEl = document.createElement('span');
  metaEl.className = 'dp-xlsx-meta';

  root.append(formulaBar, scroller, sheetTabs);
  container.appendChild(root);

  // Toolbar controls
  controls.innerHTML = '';
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'dp-input';
  searchInput.placeholder = 'Filter rows…';
  searchInput.setAttribute('aria-label', 'Filter spreadsheet rows');
  searchInput.addEventListener('input', () => {
    filterQuery = searchInput.value.trim().toLowerCase();
    applyFilterAndSort();
    scroller.scrollTop = 0;
    renderVisibleRows();
  });

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'dp-btn dp-btn-primary dp-hidden';
  saveBtn.textContent = 'Save';
  saveBtn.title = 'Save edits back to file (Ctrl/Cmd+S)';

  const saveWorkbook = () => {
    if (!dirty) return;
    if (ext === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(activeWorksheet);
      postToHost({ type: 'saveBinary', base64: bytesToBase64(new TextEncoder().encode(csv)) });
    } else {
      const bookType = ext === 'xls' ? 'biff8' : 'xlsx';
      const out = XLSX.write(workbook, { bookType, type: 'array' }) as ArrayBuffer;
      postToHost({ type: 'saveBinary', base64: bytesToBase64(new Uint8Array(out)) });
    }
    dirty = false;
    saveBtn.classList.add('dp-hidden');
  };
  saveBtn.addEventListener('click', saveWorkbook);

  const buildSheetHtml = (autoPrint: boolean) => {
    const rawHtml = XLSX.utils.sheet_to_html(activeWorksheet, {
      id: 'dp-xlsx-print-table',
      editable: false,
    });
    const tableMatch = rawHtml.match(/<table[\s\S]*<\/table>/i);
    const tableHtml = tableMatch ? tableMatch[0] : rawHtml;
    const title = `${fileName} — ${activeSheetName}`;
    return buildStandalonePrintHtml({
      title,
      bodyHtml: `<main class="dp-print-sheet">
        <div class="dp-sheet-title">${escapeHtmlText(title)}</div>
        <div class="dp-sheet-wrap">${tableHtml}</div>
      </main>`,
      extraCss: `
        @page { size: landscape; margin: 12mm; }
        .dp-print-sheet { margin: 20px auto; padding: 20px 24px; background: #fff; max-width: 1120px; border-radius: 6px; box-shadow: 0 4px 16px rgba(15,23,42,0.1); }
        .dp-sheet-title { font-size: 14px; font-weight: 700; margin-bottom: 12px; color: #0f172a; }
        .dp-sheet-wrap { overflow-x: auto; }
        table { border-collapse: collapse; width: 100%; font-size: 11px; }
        td, th { border: 1px solid #cbd5e1; padding: 5px 8px; text-align: left; white-space: nowrap; }
        tr:first-child td { background: #f1f5f9; font-weight: 700; color: #0f172a; }
        tr:nth-child(even) td { background: #f8fafc; }
      `,
      autoPrint,
    });
  };

  const printBtn = document.createElement('button');
  printBtn.type = 'button';
  printBtn.className = 'dp-btn';
  printBtn.textContent = 'Print';
  printBtn.title = 'Open printable spreadsheet in your browser';
  printBtn.addEventListener('click', () => {
    postToHost({
      type: 'printHtml',
      title: `${fileName} — ${activeSheetName}`,
      html: buildSheetHtml(true),
    });
  });

  const exportMenu = createExportMenu([
    {
      label: 'CSV (Active Sheet)',
      hint: '.csv',
      onSelect: () => {
        const csv = XLSX.utils.sheet_to_csv(activeWorksheet);
        postToHost({
          type: 'saveExport',
          defaultFileName: `${stripExtension(fileName)}-${activeSheetName}.csv`,
          content: csv,
          mimeLabel: 'CSV Files',
          extension: 'csv',
        });
      },
    },
    {
      label: 'Excel Workbook',
      hint: '.xlsx',
      onSelect: () => {
        const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
        postToHost({
          type: 'saveExport',
          defaultFileName: `${stripExtension(fileName)}.xlsx`,
          content: encodeBytesBase64(new Uint8Array(out)),
          mimeLabel: 'Excel Workbooks',
          extension: 'xlsx',
          encoding: 'base64',
        });
      },
    },
    {
      label: 'JSON (Active Sheet)',
      hint: '.json',
      onSelect: () => {
        const rows = XLSX.utils.sheet_to_json(activeWorksheet, { defval: '' });
        postToHost({
          type: 'saveExport',
          defaultFileName: `${stripExtension(fileName)}-${activeSheetName}.json`,
          content: JSON.stringify(rows, null, 2),
          mimeLabel: 'JSON Files',
          extension: 'json',
        });
      },
    },
    {
      label: 'HTML Table',
      hint: '.html',
      onSelect: () => {
        postToHost({
          type: 'saveExport',
          defaultFileName: `${stripExtension(fileName)}-${activeSheetName}.html`,
          content: buildSheetHtml(false),
          mimeLabel: 'HTML Files',
          extension: 'html',
        });
      },
    },
  ]);

  controls.append(searchInput, metaEl, saveBtn, printBtn, exportMenu.button);

  function markDirty() {
    dirty = true;
    saveBtn.classList.remove('dp-hidden');
    saveBtn.textContent = 'Save *';
  }

  function commitCellEdit(rawIdx: number, excelRowNum: number, colIdx: number, newVal: string) {
    const ref = `${colIndexToLetter(colIdx)}${excelRowNum}`;
    const trimmed = newVal.trim();

    if (trimmed.startsWith('=')) {
      activeWorksheet[ref] = { t: 'n', f: trimmed.slice(1), v: 0 };
      rawRows[rawIdx][colIdx] = trimmed;
    } else if (trimmed !== '' && Number.isFinite(Number(trimmed)) && !/^0\d/.test(trimmed)) {
      const num = Number(trimmed);
      activeWorksheet[ref] = { t: 'n', v: num };
      rawRows[rawIdx][colIdx] = String(num);
    } else {
      activeWorksheet[ref] = { t: 's', v: newVal };
      rawRows[rawIdx][colIdx] = newVal;
    }

    // Ensure worksheet !ref covers the edited cell
    const range = XLSX.utils.decode_range(activeWorksheet['!ref'] || 'A1');
    if (excelRowNum - 1 > range.e.r) range.e.r = excelRowNum - 1;
    if (colIdx > range.e.c) range.e.c = colIdx;
    activeWorksheet['!ref'] = XLSX.utils.encode_range(range);

    markDirty();
    renderVisibleRows();
  }

  formulaInput.addEventListener('keydown', (e) => {
    if (!selectedCell) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      commitCellEdit(selectedCell.rawIdx, selectedCell.row, selectedCell.col, formulaInput.value);
      formulaInput.blur();
    } else if (e.key === 'Escape') {
      const ref = `${colIndexToLetter(selectedCell.col)}${selectedCell.row}`;
      const wsCell = activeWorksheet[ref] as XLSX.CellObject | undefined;
      formulaInput.value = wsCell?.f
        ? `=${wsCell.f}`
        : rawRows[selectedCell.rawIdx]?.[selectedCell.col] ?? '';
      formulaInput.blur();
    }
  });

  function loadSheet(name: string) {
    activeSheetName = name;
    activeWorksheet = workbook.Sheets[name];
    sortCol = null;
    sortDir = 'asc';
    selectedCell = null;
    formulaInput.disabled = true;
    formulaInput.value = '';
    cellRefEl.textContent = 'A1';

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(activeWorksheet, {
      header: 1,
      defval: '',
      blankrows: true,
    });

    const maxCols = matrix.reduce(
      (max, row) => Math.max(max, Array.isArray(row) ? row.length : 0),
      0
    );

    if (matrix.length === 0 || maxCols === 0) {
      headers = [];
      rawRows = [];
      rowOriginalIndices = [];
      filteredOrder = [];
      renderHeader();
      renderVisibleRows();
      renderTabs();
      return;
    }

    const firstRow = matrix[0] ?? [];
    headers = Array.from({ length: maxCols }, (_, i) => {
      const val = firstRow[i];
      return val !== undefined && val !== '' ? String(val) : colIndexToLetter(i);
    });

    rawRows = [];
    rowOriginalIndices = [];
    for (let r = 1; r < matrix.length; r++) {
      const srcRow = matrix[r] ?? [];
      rawRows.push(
        Array.from({ length: maxCols }, (_, c) =>
          srcRow[c] !== undefined && srcRow[c] !== null ? String(srcRow[c]) : ''
        )
      );
      rowOriginalIndices.push(r + 1);
    }

    applyFilterAndSort();
    renderHeader();
    scroller.scrollTop = 0;
    renderVisibleRows();
    renderTabs();
  }

  function applyFilterAndSort() {
    filteredOrder = [];
    for (let i = 0; i < rawRows.length; i++) {
      if (
        !filterQuery ||
        rawRows[i].some((cell) => cell.toLowerCase().includes(filterQuery))
      ) {
        filteredOrder.push(i);
      }
    }

    if (sortCol !== null) {
      const col = sortCol;
      const mult = sortDir === 'asc' ? 1 : -1;
      filteredOrder.sort((aIdx, bIdx) => {
        const a = rawRows[aIdx][col] ?? '';
        const b = rawRows[bIdx][col] ?? '';
        const na = Number(a.replace(/[$,\s]/g, ''));
        const nb = Number(b.replace(/[$,\s]/g, ''));
        if (a !== '' && b !== '' && Number.isFinite(na) && Number.isFinite(nb)) {
          return (na - nb) * mult;
        }
        return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }) * mult;
      });
    }

    metaEl.textContent = `${filteredOrder.length.toLocaleString()} / ${rawRows.length.toLocaleString()} rows`;
  }

  function renderHeader() {
    thead.innerHTML = '';
    const tr = document.createElement('tr');
    const cornerTh = document.createElement('th');
    cornerTh.className = 'dp-row-num dp-sticky-corner';
    cornerTh.textContent = '#';
    tr.appendChild(cornerTh);

    headers.forEach((label, colIdx) => {
      const th = document.createElement('th');
      th.className = 'dp-sortable-th';
      const arrow = sortCol === colIdx ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';
      th.textContent = `${label}${arrow}`;
      th.title = `Sort by ${label}`;
      th.addEventListener('click', () => {
        if (sortCol === colIdx) {
          sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        } else {
          sortCol = colIdx;
          sortDir = 'asc';
        }
        applyFilterAndSort();
        renderHeader();
        renderVisibleRows();
      });
      tr.appendChild(th);
    });
    thead.appendChild(tr);
  }

  function renderVisibleRows() {
    tbody.innerHTML = '';
    const total = filteredOrder.length;
    if (total === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = Math.max(1, headers.length + 1);
      td.className = 'dp-empty-cell';
      td.textContent = filterQuery ? 'No matching rows.' : 'This sheet is empty.';
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    const viewportHeight = scroller.clientHeight || 600;
    const startIdx = Math.max(0, Math.floor(scroller.scrollTop / ROW_HEIGHT) - OVERSCAN_ROWS);
    const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN_ROWS * 2;
    const endIdx = Math.min(total, startIdx + visibleCount);

    const colSpan = headers.length + 1;
    if (startIdx > 0) {
      const topSpacer = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = colSpan;
      td.style.height = `${startIdx * ROW_HEIGHT}px`;
      td.style.padding = '0';
      td.style.border = 'none';
      topSpacer.appendChild(td);
      tbody.appendChild(topSpacer);
    }

    for (let i = startIdx; i < endIdx; i++) {
      const rawIdx = filteredOrder[i];
      const rowData = rawRows[rawIdx];
      const excelRowNum = rowOriginalIndices[rawIdx];

      const tr = document.createElement('tr');
      tr.style.height = `${ROW_HEIGHT}px`;

      const rowNumTd = document.createElement('td');
      rowNumTd.className = 'dp-row-num';
      rowNumTd.textContent = String(excelRowNum);
      tr.appendChild(rowNumTd);

      rowData.forEach((cellText, colIdx) => {
        const td = document.createElement('td');
        td.textContent = cellText;
        if (cellText !== '' && Number.isFinite(Number(cellText.replace(/[$,\s]/g, '')))) {
          td.classList.add('dp-num-cell');
        }
        if (selectedCell?.row === excelRowNum && selectedCell?.col === colIdx) {
          td.classList.add('dp-selected-cell');
        }

        td.addEventListener('click', () => {
          tbody.querySelectorAll('.dp-selected-cell').forEach((el) =>
            el.classList.remove('dp-selected-cell')
          );
          td.classList.add('dp-selected-cell');
          selectedCell = { row: excelRowNum, col: colIdx, rawIdx };
          const ref = `${colIndexToLetter(colIdx)}${excelRowNum}`;
          cellRefEl.textContent = ref;
          formulaInput.disabled = false;
          const wsCell = activeWorksheet[ref] as XLSX.CellObject | undefined;
          formulaInput.value = wsCell?.f ? `=${wsCell.f}` : cellText;
        });

        td.addEventListener('dblclick', () => {
          const ref = `${colIndexToLetter(colIdx)}${excelRowNum}`;
          const wsCell = activeWorksheet[ref] as XLSX.CellObject | undefined;
          const input = document.createElement('input');
          input.type = 'text';
          input.className = 'dp-cell-editor';
          input.value = wsCell?.f ? `=${wsCell.f}` : cellText;
          td.textContent = '';
          td.appendChild(input);
          input.focus();
          input.select();

          let committed = false;
          const finish = (save: boolean) => {
            if (committed) return;
            committed = true;
            if (save) {
              commitCellEdit(rawIdx, excelRowNum, colIdx, input.value);
              if (selectedCell?.row === excelRowNum && selectedCell?.col === colIdx) {
                formulaInput.value = input.value;
              }
            } else {
              renderVisibleRows();
            }
          };

          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              finish(true);
            } else if (e.key === 'Escape') {
              finish(false);
            }
          });
          input.addEventListener('blur', () => finish(true));
        });

        tr.appendChild(td);
      });

      tbody.appendChild(tr);
    }

    const remaining = total - endIdx;
    if (remaining > 0) {
      const bottomSpacer = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = colSpan;
      td.style.height = `${remaining * ROW_HEIGHT}px`;
      td.style.padding = '0';
      td.style.border = 'none';
      bottomSpacer.appendChild(td);
      tbody.appendChild(bottomSpacer);
    }
  }

  function renderTabs() {
    sheetTabs.innerHTML = '';
    for (const name of workbook.SheetNames) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.className = name === activeSheetName ? 'dp-sheet-tab dp-active' : 'dp-sheet-tab';
      btn.setAttribute('aria-selected', String(name === activeSheetName));
      btn.textContent = name;
      btn.addEventListener('click', () => loadSheet(name));
      sheetTabs.appendChild(btn);
    }
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && dirty) {
      e.preventDefault();
      saveWorkbook();
    }
  };

  let rafPending = false;
  const onScroll = () => {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      renderVisibleRows();
    });
  };
  scroller.addEventListener('scroll', onScroll);
  window.addEventListener('resize', onScroll);
  window.addEventListener('keydown', onKeyDown);

  loadSheet(activeSheetName);

  return () => {
    scroller.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    window.removeEventListener('keydown', onKeyDown);
    exportMenu.dispose();
  };
}
