// Keep service worker alive
const port = chrome.runtime.connect({ name: 'keepAlive' });
setInterval(() => port.postMessage({ type: 'KEEPALIVE' }), 20000);
port.onDisconnect.addListener(() => chrome.runtime.connect({ name: 'keepAlive' }));

// ── Types ──────────────────────────────────────────────────────────────────────

interface ParseResult {
  name: string;
  side: 'BACK' | 'LAY';
  odds: string;
}

// ── Shared utilities ───────────────────────────────────────────────────────────

const EXCLUDED_CLS  = ['header'];

function hasBettingClass(el: Element): boolean {
  const cls = (el.getAttribute('class') || '').toLowerCase();
  // Match standalone back/lay/yes/no AND numbered variants (back1, back2, back3, lay1…)
  // used by Match Odds 3-price columns on royaleexch.com and similar sites.
  const hasBet = /\b(back|lay|yes|no)\b/.test(cls) || /\b(back|lay)\d+\b/.test(cls);
  const excluded = EXCLUDED_CLS.some(k => cls.includes(k));
  return hasBet && !excluded;
}

/**
 * First numeric text node inside el, skipping <small> subtrees.
 * Reads the real odds (e.g. 68) and ignores min-stake labels (e.g. Min:10).
 */
function extractOdds(el: HTMLElement): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    let p = node.parentElement;
    let skip = false;
    while (p && p !== el) {
      const tag = p.tagName;
      const cls = (p.getAttribute('class') || '').toLowerCase();
      if (tag === 'SMALL' || cls.includes('volume') || cls.includes('stake')) { skip = true; break; }
      p = p.parentElement;
    }
    if (skip) continue;
    const t = (node.textContent ?? '').trim();
    // Integer odds (Fancy / Bookmaker): e.g. 36, 78, 108
    if (/^\d{1,4}$/.test(t)) return t;
    // Decimal odds (Match Odds): e.g. 1.76, 2.22
    if (/^\d{1,4}\.\d+$/.test(t) && parseFloat(t) >= 1.01) return t;
  }
  return '';
}

/**
 * All text in container that is NOT inside a betting button subtree.
 * Used to detect whether a container owns market-name text.
 */
function textOutsideButtons(container: HTMLElement): string {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
  let out = '';
  let node: Node | null;
  while ((node = walker.nextNode())) {
    let p = node.parentElement;
    let inside = false;
    while (p && p !== container) {
      if (hasBettingClass(p)) { inside = true; break; }
      p = p.parentElement;
    }
    if (!inside) out += node.textContent ?? '';
  }
  return out;
}

// Words that appear as UI actions (bet-slip buttons) but are not market names.
const ACTION_WORD = /^(place|submit|confirm|cancel|reset|stake|enter|close|login|register)\b/i;

/**
 * First text node in container that has 4+ consecutive letters,
 * skipping betting-button subtrees, <small> elements, and action-word text.
 */
function marketNameFromContainer(container: HTMLElement): string {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    let p = node.parentElement;
    let skip = false;
    while (p && p !== container) {
      if (hasBettingClass(p)) { skip = true; break; }
      if (p.tagName === 'SMALL') { skip = true; break; }
      p = p.parentElement;
    }
    if (skip) continue;
    const t = (node.textContent ?? '').trim();
    if (/\b[a-zA-Z]{5,}\b/.test(t) && !ACTION_WORD.test(t)) return t;
  }
  return '';
}

// ─────────────────────────────────────────────────────────────────────────────
// TABLE PARSER  — sites using <table><tr><td> (allPanel, gameball, etc.)
// ─────────────────────────────────────────────────────────────────────────────

function tableParser(target: HTMLElement): ParseResult | null {
  // Stage 1 – cell
  const cell = target.closest('td, th') as HTMLElement | null;
  if (!cell) return null;

  // Stage 2 – row
  const row = cell.closest('tr') as HTMLElement | null;
  if (!row) return null;

  // Stage 3 – odds
  const oddsValue = extractOdds(cell);
  if (!oddsValue) return null;

  // Stage 4 – bet type from cell class (including numbered variants back1/lay1 etc.)
  const cls = (cell.getAttribute('class') || '').toLowerCase();
  let betType: 'yes' | 'no' | null = null;
  if      ((/\bback\b/.test(cls) || /\bback\d+\b/.test(cls)) && !/back-header/.test(cls)) betType = 'yes';
  else if ((/\blay\b/.test(cls)  || /\blay\d+\b/.test(cls))  && !/lay-header/.test(cls))  betType = 'no';
  else if (/\bno\b/.test(cls))                                                              betType = 'no';
  else if (/\byes\b/.test(cls))                                                             betType = 'yes';

  // Fallback – scan backwards through header rows for column label
  if (!betType) {
    const table = cell.closest('table');
    if (table) {
      const allRows = Array.from(table.querySelectorAll('tr'));
      const rowIdx  = allRows.indexOf(row as HTMLTableRowElement);
      const cellIdx = Array.from(row.querySelectorAll('td, th')).indexOf(cell);
      for (let ri = (rowIdx >= 0 ? rowIdx - 1 : allRows.length - 1); ri >= 0; ri--) {
        const hCells = Array.from(allRows[ri].querySelectorAll('th, td'));
        const hTexts = hCells.map(h => (h.textContent ?? '').toLowerCase());
        if (!hTexts.some(t => /\b(?:no|yes|back|lay)\b/.test(t))) continue;
        const ht = cellIdx < hTexts.length ? hTexts[cellIdx] : '';
        if      (/\b(?:yes|back)\b/.test(ht)) betType = 'yes';
        else if (/\b(?:no|lay)\b/.test(ht))   betType = 'no';
        break;
      }
    }
  }

  // Last resort – positional (first numeric column = No, second = Yes)
  if (!betType) {
    let colEl: HTMLElement | null = cell;
    while (colEl && colEl.parentElement !== row) colEl = colEl.parentElement;
    if (colEl) {
      const numSibs = (Array.from(row.children) as HTMLElement[]).filter(s => /\d/.test(s.textContent ?? ''));
      const idx = numSibs.indexOf(colEl);
      if (idx === 0) betType = 'no';
      else if (idx >= 1) betType = 'yes';
    }
  }

  if (!betType) return null;

  // Stage 5 – market name from first cell of the row
  const nameCell = row.querySelector('td:first-child, th:first-child') as HTMLElement | null;
  if (!nameCell) return null;
  const marketName = marketNameFromContainer(nameCell);
  if (!marketName) return null;

  return { name: marketName, side: betType === 'yes' ? 'BACK' : 'LAY', odds: oddsValue };
}

// ─────────────────────────────────────────────────────────────────────────────
// DIV PARSER  — sites using nested divs/buttons (parker777, nitinn247, etc.)
// ─────────────────────────────────────────────────────────────────────────────

function divParser(target: HTMLElement): ParseResult | null {
  // Skip generic action buttons (e.g. "Place Bet", "Confirm") that are not
  // odds cells. A <button>/<input> without a betting class on itself or its
  // immediate parent is never a real odds button.
  if (target.tagName === 'BUTTON' || (target as HTMLInputElement).type === 'submit') {
    if (!hasBettingClass(target) && !(target.parentElement && hasBettingClass(target.parentElement))) {
      return null;
    }
  }

  // Stage 1 – normalize: walk up from the clicked element (could be SMALL,
  // SPAN, SVG, etc.) until we reach the actual betting button with a
  // back/lay/yes/no class. Max 6 levels so we never escape the button.
  let button: HTMLElement | null = null;
  let el: HTMLElement | null = target;
  for (let d = 0; d < 6 && el && el !== document.body; d++, el = el.parentElement) {
    if (hasBettingClass(el)) { button = el; break; }
  }
  if (!button) return null;

  // Stage 2 – bet type from button class (including numbered variants back1/lay1 etc.)
  const btnCls = (button.getAttribute('class') || '').toLowerCase();
  let betType: 'yes' | 'no' | null = null;
  if      (/\bback\b/.test(btnCls) || /\bback\d+\b/.test(btnCls)) betType = 'yes';
  else if (/\blay\b/.test(btnCls)  || /\blay\d+\b/.test(btnCls))  betType = 'no';
  else if (/\byes\b/.test(btnCls))                                  betType = 'yes';
  else if (/\bno\b/.test(btnCls))                                   betType = 'no';

  // Fallback – position among sibling betting buttons (leftmost = No)
  if (!betType && button.parentElement) {
    const bettingSibs = (Array.from(button.parentElement.children) as HTMLElement[])
      .filter(s => hasBettingClass(s));
    const idx = bettingSibs.indexOf(button);
    if (idx === 0) betType = 'no';
    else if (idx >= 1) betType = 'yes';
  }

  if (!betType) return null;

  // Stage 3 – odds: first numeric text node in button, ignoring <small>
  const oddsValue = extractOdds(button);
  if (!oddsValue) return null;

  // Stage 4 – market container: walk up from button's parent until we find
  // an ancestor whose text (outside betting buttons) contains 4+ letters.
  // Hard limit: 8 levels — never reach body/root.
  let container: HTMLElement | null = null;
  let parent: HTMLElement | null = button.parentElement;
  for (let d = 0; d < 8 && parent && parent !== document.body; d++, parent = parent.parentElement) {
    if (/\b[a-zA-Z]{5,}\b/.test(textOutsideButtons(parent))) { container = parent; break; }
  }
  if (!container) return null;

  // Stage 5 – market name: search only inside container,
  // skipping betting-button subtrees and <small> elements
  const marketName = marketNameFromContainer(container);
  if (!marketName) return null;

  return { name: marketName, side: betType === 'yes' ? 'BACK' : 'LAY', odds: oddsValue };
}

// ─────────────────────────────────────────────────────────────────────────────
// PARSER FACTORY
// ─────────────────────────────────────────────────────────────────────────────

function parse(target: HTMLElement): ParseResult | null {
  // If the click is inside a table cell, use the table parser.
  // Otherwise, use the div/button parser.
  if (target.closest('td, th')) return tableParser(target);
  return divParser(target);
}

// ── Main click listener ────────────────────────────────────────────────────────

document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const result = parse(target);
  if (!result) return;

  chrome.runtime.sendMessage({
    type: 'ODDS_CLICKED',
    name:  result.name,
    side:  result.side,
    odds:  result.odds,
    path:  location.pathname + location.search + location.hash,
  }).catch(() => {});
}, true);
