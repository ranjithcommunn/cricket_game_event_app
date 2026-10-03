import { ONE_CLICK_CHECKBOX_SELECTORS, STAKE_PRESET_ADAPTERS } from '../shared/selectors';

// Keep service worker alive
const port = chrome.runtime.connect({ name: 'keepAlive' });
setInterval(() => port.postMessage({ type: 'KEEPALIVE' }), 20000);
port.onDisconnect.addListener(() => chrome.runtime.connect({ name: 'keepAlive' }));

// ── Types ──────────────────────────────────────────────────────────────────────

interface ParseResult {
  name: string;
  side: 'BACK' | 'LAY';
  odds: string;
  el: HTMLElement;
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
    if (/\b[a-zA-Z]{4,}\b/.test(t) && !ACTION_WORD.test(t)) return t;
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

  return { name: marketName, side: betType === 'yes' ? 'BACK' : 'LAY', odds: oddsValue, el: cell };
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
    if (/\b[a-zA-Z]{4,}\b/.test(textOutsideButtons(parent))) { container = parent; break; }
  }
  if (!container) return null;

  // Stage 5 – market name: search only inside container,
  // skipping betting-button subtrees and <small> elements
  const marketName = marketNameFromContainer(container);
  if (!marketName) return null;

  return { name: marketName, side: betType === 'yes' ? 'BACK' : 'LAY', odds: oddsValue, el: button };
}

// ─────────────────────────────────────────────────────────────────────────────
// PARSER FACTORY
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Exact parser for sites that publish the bet on the odds button itself, via
 * data-odd-type="back|lay" plus data-price. Confirmed on the playbro.live /
 * 1luck.one / 1explay.live / anexch.vip mirrors.
 *
 * Needed because those sites defeat hasBettingClass completely: their theme
 * tokens look like bg-bg_color_layBtnBg, where "lay" sits inside a single
 * underscore-joined word, so /\blay\b/ never matches. With no betting button
 * recognised, the heuristics fell through to unrelated markup — a real click
 * on a Fancy runner reported `Sports | LAY | odds=0`, the name coming from the
 * sidebar. Reading the attributes is exact, so this is tried first.
 *
 * Returns null unless both attributes are present and well-formed, so every
 * other site falls through to the heuristic parsers untouched.
 */
function dataAttrParser(target: HTMLElement): ParseResult | null {
  const button = target.closest<HTMLElement>('[data-odd-type][data-price]');
  if (!button) return null;

  const oddType = (button.getAttribute('data-odd-type') ?? '').trim().toLowerCase();
  if (oddType !== 'back' && oddType !== 'lay') return null;

  const odds = (button.getAttribute('data-price') ?? '').trim();
  if (!/^\d{1,6}(\.\d+)?$/.test(odds)) return null;

  // Suspended/disabled runners must not produce a bet.
  if (button.hasAttribute('disabled') || button.getAttribute('aria-disabled') === 'true') {
    return null;
  }

  const name = marketNameForOddsButton(button);
  if (!name) return null;

  return { name, side: oddType === 'back' ? 'BACK' : 'LAY', odds, el: button };
}

/**
 * Market/runner name for a data-attribute odds button. Reads the row's own
 * title attribute in preference to its text, since the visible label is
 * line-clamped and would otherwise come back truncated.
 */
function marketNameForOddsButton(button: HTMLElement): string | null {
  const row = button.closest<HTMLElement>('[role="listitem"], [role="row"]');

  if (row) {
    // Scope to the row header so this can never pick up the odds buttons'
    // own title ("Lay odds 83, size 100").
    const header = row.querySelector<HTMLElement>('[role="rowheader"]');
    if (header) {
      const titled = header.querySelector<HTMLElement>('[title]')?.getAttribute('title')?.trim();
      if (titled) return titled;

      const aria = header.getAttribute('aria-label')?.trim();
      // e.g. "Runner: 15 Over WIW 1. Bet delay: 0 seconds"
      const m = aria?.match(/^Runner:\s*(.+?)\.\s*Bet delay:/i);
      if (m) return m[1].trim();

      const text = (header.textContent ?? '').trim();
      if (text) return text;
    }
  }

  // Fallback: the enclosing market section names itself.
  const section = button.closest<HTMLElement>('section[aria-label]');
  const label = section?.getAttribute('aria-label')?.trim();
  const fancy = label?.match(/^Fancy market:\s*(.+)$/i);
  if (fancy) return fancy[1].trim();

  return null;
}

function parse(target: HTMLElement): ParseResult | null {
  // Exact attribute-driven parse first — only matches sites that publish it.
  const exact = dataAttrParser(target);
  if (exact) return exact;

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

// ─────────────────────────────────────────────────────────────────────────────
// HOVER-ARM PROTOTYPE (parent site only) — experimental branch
//
// SAFETY: this block only ever sends a HOVER_ARMED message. It never calls
// .click(), never dispatches mouse/pointer events, never touches chrome.debugger.
// Real bet clicks are only ever produced by the existing admin-signal path in
// the service worker, triggered separately from this file entirely.
// ─────────────────────────────────────────────────────────────────────────────

const HOVER_ARM_DELAY = 250;

let isParentSite = false;
let hoverTimer: ReturnType<typeof setTimeout> | null = null;
let hoverEl: HTMLElement | null = null;
let armedEl: HTMLElement | null = null;

function computeIsParentSite(siteConfigs: unknown): boolean {
  const configs = (siteConfigs as { url: string; parent?: boolean }[] | undefined) ?? [];
  return configs.some((c) => {
    if (!c.parent) return false;
    try { return new URL(c.url).hostname === location.hostname; } catch { return false; }
  });
}

chrome.storage.local.get('siteConfigs').then(({ siteConfigs }) => {
  isParentSite = computeIsParentSite(siteConfigs);
  if (isParentSite) {
    setupParentOneClickWatcher();
    setupParentStakeWatcher();
  }
});

// Keep isParentSite live if the popup toggles it while this page stays open.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.siteConfigs) return;
  isParentSite = computeIsParentSite(changes.siteConfigs.newValue);
  if (!isParentSite) {
    // Parent designation was removed from this site — clear any live hover state.
    if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
    hoverEl = null;
    clearArmedVisuals();
  } else {
    setupParentOneClickWatcher();
    setupParentStakeWatcher();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PARENT NATIVE 1-CLICK WATCHER
//
// The parent site's own "1 Click Betting" checkbox is the authoritative trigger
// for syncing native 1-click to destinations — not hover, not the popup toggle.
// This watches ONLY the parent's own checkbox and only ever reports its state;
// it never clicks/modifies it (that would be indistinguishable from a real user
// action and this file has no business touching the parent's own control).
// ─────────────────────────────────────────────────────────────────────────────

let parentOneClickWatcherStarted = false;
let lastKnownParentOneClickState = false;
let parentOneClickObserver: MutationObserver | null = null;

function setupParentOneClickWatcher(): void {
  if (parentOneClickWatcherStarted) return; // idempotent — never attach twice
  const selector = ONE_CLICK_CHECKBOX_SELECTORS[location.hostname];
  if (!selector) return; // no confirmed adapter for this domain — do nothing

  parentOneClickWatcherStarted = true;

  function checkAndReport(): void {
    const el = document.querySelector(selector) as HTMLInputElement | null;
    const checked = el?.checked === true;
    if (checked === lastKnownParentOneClickState) return;
    lastKnownParentOneClickState = checked;
    console.log(`[ONECLICK][PARENT] ${location.hostname} changed=${checked}`);
    chrome.runtime.sendMessage({
      type: 'PARENT_ONECLICK_CHANGED',
      enabled: checked,
    }).catch(() => {});
  }

  // Native 'change' event — fires reliably on direct user clicks of the checkbox.
  document.addEventListener('change', (e) => {
    const target = e.target as HTMLElement;
    if (target.matches?.(selector)) checkAndReport();
  }, true);

  // MutationObserver fallback — catches React/MUI re-rendering the checkbox node
  // (which would silently drop the native listener above) without polling.
  const container =
    (document.querySelector(selector) as HTMLElement | null)?.closest('.one-click-betting-container') ??
    document.body;
  parentOneClickObserver = new MutationObserver(() => checkAndReport());
  parentOneClickObserver.observe(container, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'checked'],
  });

  checkAndReport(); // establish/report baseline — if already checked, sync should still happen
}

// ── Parent stake watcher ──────────────────────────────────────────────────────
// The site's native 1-Click mode bets whichever preset is selected on the page,
// so the stake the user picks on the PARENT is the one that actually matters.
// Mirroring it to the destinations means the user sets the stake once, on the
// site, instead of keeping a second number in our settings aligned with each
// site's own preset list.
//
// Reads the selection only — never writes to the site's preset inputs.
// Overwriting those would permanently change the user's own saved presets, and
// a half-committed write would mean betting an amount they never chose.

let parentStakeWatcherStarted = false;
let lastKnownParentStake: number | null = null;

/**
 * Currently selected preset on this page, or null.
 *
 * Returns null in two different situations the caller must not confuse:
 * nothing is selected, and the row is in edit mode. In edit mode the site
 * drops the selected class from every wrapper and makes the inputs editable
 * (confirmed on khelking.buzz), so a reading taken then means "unknown", not
 * "the user deselected everything".
 */
function readParentSelectedStake(): { stake: number | null; editing: boolean } {
  const adapter = STAKE_PRESET_ADAPTERS[location.hostname];
  if (!adapter) return { stake: null, editing: false };

  const items = Array.from(document.querySelectorAll(adapter.itemSelector));
  if (!items.length) return { stake: null, editing: false };

  const editing = items.some((el) => {
    const input = el.querySelector(adapter.valueSelector) as HTMLInputElement | null;
    return !!input && getComputedStyle(input).pointerEvents !== 'none';
  }) && !items.some((el) => el.classList.contains(adapter.selectedClass));

  const selected = items.find((el) => el.classList.contains(adapter.selectedClass));
  if (!selected) return { stake: null, editing };

  const valueEl = selected.querySelector(adapter.valueSelector) as HTMLInputElement | null;
  if (!valueEl) return { stake: null, editing };

  const num = parseFloat(valueEl.value.replace(/,/g, ''));
  return { stake: isNaN(num) ? null : num, editing };
}

function setupParentStakeWatcher(): void {
  if (parentStakeWatcherStarted) return; // idempotent — never attach twice
  const adapter = STAKE_PRESET_ADAPTERS[location.hostname];
  if (!adapter) return; // no confirmed adapter for this domain — do nothing

  parentStakeWatcherStarted = true;

  function checkAndReport(): void {
    const { stake, editing } = readParentSelectedStake();
    // Don't broadcast while the row is mid-edit: the selection is genuinely
    // absent then, and syncing it would push a meaningless value to every
    // destination.
    if (editing || stake === null) return;
    if (stake === lastKnownParentStake) return;
    lastKnownParentStake = stake;
    console.log(`[STAKE][PARENT] ${location.hostname} selected=${stake}`);
    chrome.runtime.sendMessage({
      type: 'PARENT_STAKE_CHANGED',
      stake,
    }).catch(() => {});
  }

  document.addEventListener('click', () => {
    // After the site has applied its own selected class.
    setTimeout(checkAndReport, 120);
  }, true);

  const container =
    (document.querySelector(adapter.itemSelector) as HTMLElement | null)?.closest(
      '.one-click-betting-container',
    ) ?? document.body;
  new MutationObserver(() => checkAndReport()).observe(container, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'value'],
  });

  checkAndReport(); // baseline
}

// ── Visual feedback: badge + highlight (extension-prefixed, isolated) ─────────

const BADGE_ID = '__cext_hover_armed_badge';
const HIGHLIGHT_CLASS = '__cext_hover_armed_el';

function ensureBadgeStyles(): void {
  if (document.getElementById('__cext_hover_armed_style')) return;
  const style = document.createElement('style');
  style.id = '__cext_hover_armed_style';
  style.textContent = `
    #${BADGE_ID} {
      position: fixed;
      bottom: 16px;
      right: 16px;
      z-index: 2147483647;
      background: #111827;
      color: #f0f4f8;
      border: 1px solid #f5a623;
      border-radius: 8px;
      padding: 8px 12px;
      font: 600 12px/1.4 -apple-system, system-ui, sans-serif;
      box-shadow: 0 4px 16px rgba(0,0,0,0.4);
      pointer-events: none;
    }
    #${BADGE_ID} .__cext_label { color: #f5a623; font-size: 10px; letter-spacing: 0.5px; }
    .${HIGHLIGHT_CLASS} {
      outline: 2px solid #f5a623 !important;
      outline-offset: -2px !important;
    }
  `;
  document.documentElement.appendChild(style);
}

function showArmedBadge(name: string, side: string, odds: string): void {
  ensureBadgeStyles();
  let badge = document.getElementById(BADGE_ID);
  if (!badge) {
    badge = document.createElement('div');
    badge.id = BADGE_ID;
    document.documentElement.appendChild(badge);
  }
  badge.innerHTML = `<div class="__cext_label">ARMED</div>${name} | ${side} | ${odds}`;
}

function clearArmedVisuals(): void {
  armedEl?.classList.remove(HIGHLIGHT_CLASS);
  armedEl = null;
  document.getElementById(BADGE_ID)?.remove();
}

// ── Dwell-timer hover detection (delegated pointerover, no continuous mousemove) ──

document.addEventListener('pointerover', (e) => {
  if (!isParentSite) return;
  const target = e.target as HTMLElement;
  const result = parse(target);

  if (!result) {
    if (hoverEl) {
      console.log('[HOVER] CANCEL (moved off candidate)');
      if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
      hoverEl = null;
    }
    return;
  }

  // Same candidate element already being tracked — don't restart the timer
  // on every bubbled pointerover from its children.
  if (result.el === hoverEl) return;

  if (hoverTimer) clearTimeout(hoverTimer);
  hoverEl = result.el;
  console.log(`[HOVER] ENTER ${result.name} | ${result.side} | ${result.odds}`);

  const candidateEl = result.el;
  hoverTimer = setTimeout(() => {
    if (hoverEl !== candidateEl) return; // pointer already moved to a different candidate

    const oddsNum = parseFloat(result.odds);
    if (!result.name || (result.side !== 'BACK' && result.side !== 'LAY') || isNaN(oddsNum) || oddsNum < 1.01) {
      console.log('[HOVER] CANCEL (invalid candidate on arm)');
      return;
    }

    console.log(`[ARMED] ${result.name} | ${result.side} | ${result.odds}`);

    armedEl?.classList.remove(HIGHLIGHT_CLASS);
    armedEl = candidateEl;
    armedEl.classList.add(HIGHLIGHT_CLASS);
    showArmedBadge(result.name, result.side, result.odds);

    chrome.runtime.sendMessage({
      type: 'HOVER_ARMED',
      name: result.name,
      side: result.side,
      odds: result.odds,
      parentDomain: location.hostname,
    }).catch(() => {});
  }, HOVER_ARM_DELAY);
}, true);

document.addEventListener('pointerout', (e) => {
  if (!isParentSite || !hoverEl) return;
  const related = e.relatedTarget as HTMLElement | null;
  if (related && hoverEl.contains(related)) return; // still inside the same candidate
  console.log('[HOVER] CANCEL (pointer left candidate)');
  if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
  hoverEl = null;
}, true);
