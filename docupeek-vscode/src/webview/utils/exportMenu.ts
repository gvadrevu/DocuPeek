export interface ExportMenuItem {
  label: string;
  hint?: string;
  onSelect: () => void | Promise<void>;
}

export function stripExtension(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || 'document';
}

export function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Renders an "Export ▾" button whose popover is mounted on document.body with fixed
 * positioning so horizontal scrolling on the toolbar never clips the menu.
 */
export function createExportMenu(
  items: ExportMenuItem[],
  label = 'Export ▾'
): { button: HTMLButtonElement; dispose: () => void } {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'dp-btn';
  button.textContent = label;
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');

  let menuEl: HTMLDivElement | null = null;

  const close = () => {
    if (menuEl) {
      menuEl.remove();
      menuEl = null;
    }
    button.setAttribute('aria-expanded', 'false');
    button.classList.remove('dp-btn-active');
  };

  const onOutsideClick = (event: MouseEvent) => {
    if (!menuEl) return;
    const target = event.target as Node | null;
    if (target && (menuEl.contains(target) || button.contains(target))) return;
    close();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && menuEl) {
      close();
      button.focus();
    }
  };

  const open = () => {
    close();
    const rect = button.getBoundingClientRect();
    const menu = document.createElement('div');
    menu.className = 'dp-export-menu';
    menu.setAttribute('role', 'menu');

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dp-export-menu-item';
      btn.setAttribute('role', 'menuitem');

      const labelSpan = document.createElement('span');
      labelSpan.textContent = item.label;
      btn.appendChild(labelSpan);

      if (item.hint) {
        const hintSpan = document.createElement('span');
        hintSpan.className = 'dp-export-menu-hint';
        hintSpan.textContent = item.hint;
        btn.appendChild(hintSpan);
      }

      btn.addEventListener('click', () => {
        close();
        void item.onSelect();
      });
      menu.appendChild(btn);
    }

    document.body.appendChild(menu);
    const menuWidth = menu.offsetWidth || 190;
    const maxLeft = Math.max(8, window.innerWidth - menuWidth - 8);
    menu.style.left = `${Math.max(8, Math.min(rect.left, maxLeft))}px`;
    menu.style.top = `${Math.min(rect.bottom + 6, window.innerHeight - menu.offsetHeight - 8)}px`;

    menuEl = menu;
    button.setAttribute('aria-expanded', 'true');
    button.classList.add('dp-btn-active');
  };

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menuEl) close();
    else open();
  });

  document.addEventListener('mousedown', onOutsideClick);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', close);
  window.addEventListener('scroll', close, true);

  return {
    button,
    dispose: () => {
      close();
      document.removeEventListener('mousedown', onOutsideClick);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    },
  };
}

/**
 * Wraps an arbitrary HTML body snippet inside a clean, print-ready standalone HTML document
 * with an optional browser Print / Save as PDF bar (hidden in @media print).
 */
export function buildStandalonePrintHtml(options: {
  title: string;
  bodyHtml: string;
  extraCss?: string;
  autoPrint?: boolean;
}): string {
  const { title, bodyHtml, extraCss = '', autoPrint = false } = options;
  const safeTitle = escapeHtmlText(title);
  const printBar = autoPrint
    ? `<div class="dp-print-banner" id="dp-print-banner">
         <span class="dp-print-banner-title">${safeTitle}</span>
         <button type="button" class="dp-print-banner-btn" onclick="window.print()">Print / Save as PDF</button>
       </div>`
    : '';
  const printScript = autoPrint
    ? `<script>window.addEventListener('load',function(){setTimeout(function(){try{window.print();}catch(e){}},260);});</script>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    @page { margin: 16mm; }
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: #f1f5f9;
      color: #1e293b;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 14px;
      line-height: 1.65;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .dp-print-banner {
      position: sticky;
      top: 0;
      z-index: 100;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 20px;
      background: #0f172a;
      color: #f8fafc;
      font-size: 13px;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.25);
    }
    .dp-print-banner-title {
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .dp-print-banner-btn {
      appearance: none;
      border: 1px solid #38bdf8;
      background: #0284c7;
      color: #ffffff;
      font-size: 12px;
      font-weight: 600;
      padding: 6px 14px;
      border-radius: 5px;
      cursor: pointer;
      white-space: nowrap;
    }
    .dp-print-banner-btn:hover { background: #0369a1; }
    @media print {
      body { background: #ffffff !important; }
      .dp-print-banner { display: none !important; }
      .dp-print-sheet {
        box-shadow: none !important;
        margin: 0 !important;
        padding: 0 !important;
        max-width: none !important;
        border: none !important;
      }
    }
    ${extraCss}
  </style>
</head>
<body>
  ${printBar}
  ${bodyHtml}
  ${printScript}
</body>
</html>`;
}
