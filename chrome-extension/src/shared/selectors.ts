// Mirrors the gameball profile from mobile-app/src/config/selectorProfiles.ts
// Keep in sync when new sites are added.

export const AMOUNT_SELECTORS = [
  '#stake-input',
  'input[placeholder="Amount"]',
  'input[placeholder="Enter amount"]',
  'input#stake',
  'input[id^="stake_"]',
  '.bet-mobile-show input.form-control',
  'input[placeholder="Stack"]',
  '.mv-stakes input.form-control',
  'input.set-stake-form-input',
  'input.betStack-inputInp:not([disabled])',
  '.bet-table input.form-control:not([readonly])',
  'span#stake',
  'input[pbautofocus]',
  'input[formcontrolname="stake"]',
  '.justify-between.mx-2.gap-2 > input',
  'input.profit-input',
  '.inputset .stakeinput',
  '.stake-ctn input.row-input',
  '#stakeInput',
  '#dcModalInput',
  'input.bs_stakes_i',
  'td.col-stake input',
  'input[id^="bet-stake-"]',
  'input[id^="betAmount"]',
  'input.MuiInputBase-inputAdornedEnd:not(.MuiInputBase-inputAdornedStart):not([name="password"]):not([id*="password"]):not([autocomplete="current-password"]):not([autocomplete="new-password"])',
  'input#outlined-adornment-weight[placeholder="0"]',
  'input#outlined-adornment-weight',
  '.BetPlacing__stake input.native-input',
  // r777.us desktop: two bet-amt inputs — Rate (type="text", step="0.01") and
  // Stake (type="number"). Specific selectors MUST come before bare input.bet-amt.
  'input.bet-amt[type="number"]',
  '.betslip-group:not(.mr-1) input.bet-amt',
  '.mobile-input-plus.float-right input.bet-amt',
  '.mobile-input-plus.float-right input.form-control',
  'input.bet-amt',
  '.place-bet-stake input.form-control',
  'input[placeholder^="Min Stake"]',
  '.bet-amount-box input.form-control',
  'input[name="stake"]',
  'input.stakeinput.w-100',
  'input.stakeinput',
  '.score-btn input.btn-input',
  'input[placeholder="Stake"]',
  // sky-exchange.com / bxawscf.sky-exchange.com
  'dd.col-stake input#inputStake',
  'input#inputStake',
  // lordsx.com
  'input[placeholder="Enter Stake"]',
];

const COMMON_BUTTON_SELECTORS = [
  '.place-bet-btn-box button.btn-success',
  '.place-bet-action-buttons button.btn-success',
  '.place-bet-modal button.btn-primary',
  'button.ready-place-bet-btn',
  'button.BetPlacing__btn--place',
  'button.btn-betplace',
  'button.btn-place-bet',
  'button.place-bet-btn',
  'button.place-bet',
  'input#fancyBet',
  '.placeBetCol input[type="button"]',
  'input[value^="PLACE BET"]',
  'button.btn-po',
  'a#placeBet',
  'button[id^="btnPlaceBet"]',
  'button.btn-send',
  'button.place-btn',
  'button.border-border_color_placeBetBtn',
  'button.dcPlaceBetBtn',
  'button.bs_pb',
  '.bets-btn button[type="submit"]',
  // r777.us desktop: Place Bet is <span class="btn-place-bet btn-green">.
  // Must match before bare span.btn-place-bet which also hits the quickpick spans (btn-ask).
  'span.btn-place-bet.btn-green',
  'span.btn-place-bet',
  'button.btn-placebet',
  '.place-bet-btn button.btn-primary',
  '.place-bt-bet',
  'a[ng-click="ctrl.submitBet()"]',
  'button.btn-bet',
  '.w-65.shadow-md.cursor-pointer',
  '.confirmation-buttons button.submit',
  '.footer button.submit',
  '.bg-green-600.border-green-700',
  'button.place-but',
  'button.placeBetBtn',
  'button[type="submit"]',
  // sky-exchange.com — Place Bets is an <a> tag with id="placeBets"
  'a#placeBets',
  // tigerbet24.com — Place Bet button inside bet-input-container
  '.bet-input-container button.btn-success',
  // jeetoyaaro.com — Place Bet has class "placebg"; Cancel has "cancelbg"
  'button.placebg',
  // cric365online.com — Place Bet has class "bs-btn-place"; id is dynamic
  // (tied to marketId) so not usable, but the class is stable. Cancel has "bs-btn-cancel".
  'button.bs-btn-place',
  // Last-resort fallback: buttons with no usable class/id at all (only plain
  // Tailwind utility classes), matched by exact visible text instead — see
  // findPlaceBetPosition's "text:" handling. Keep at the end of this array so
  // it never wins over a real, site-specific selector above.
  // strikerate365.com — Place Bet button has zero semantic classes.
  'text:Place Bet',
];

export const UP_BUTTON_SELECTORS = [
  '.bet-up-btn',
  '#bet_place_btn',
  ...COMMON_BUTTON_SELECTORS,
];

export const DOWN_BUTTON_SELECTORS = [
  '.bet-down-btn',
  '#bet_place_cnt',
  ...COMMON_BUTTON_SELECTORS,
];

export const CONFIRM_SELECTORS = ['a[ng-click="modalOptions.ok()"]'];
export const DISPLAY_SELECTORS = ['.betslip_stake'];

// Blocking modal/popup close buttons — auto-dismissed before bet placement.
// These are overlays that appear on top of the bet slip (Rules, T&C, info dialogs).
// Must NOT match the bet slip panel itself or game UI close buttons.
export const DISMISS_SELECTORS = [
  // Angular ng-bootstrap modal (ngb-modal) — allPanel sites: onex777, guru365, mahiplay, etc.
  'ngb-modal-window button.close',
  'ngb-modal-window button.btn-close',
  'ngb-modal-window [aria-label="Close"]',
  'ngb-modal-window [aria-label="close"]',
  // Bootstrap modal (visible/open state)
  '.modal.show .modal-header .close',
  '.modal.show .modal-header .btn-close',
  '.modal.show button[data-dismiss="modal"]',
  '.modal.show button[data-bs-dismiss="modal"]',
  // Angular CDK / Material overlay dialogs
  'mat-dialog-container button[mat-dialog-close]',
  'mat-dialog-container button[aria-label="Close"]',
  // MUI Dialog — generic aria-label
  '.MuiDialog-root button[aria-label="close"]',
  '.MuiDialog-root button[aria-label="Close"]',
  // MUI rules-dialog — mydada copy sites (khelking, mahiplay, vipking, etc.)
  // Close button DOM: <button class="MuiIconButton-root close-btn">
  'button.close-btn',
  '.stl-dialog-title button',
  '.title-close-icon button',
];

export interface SelectorProfile {
  amountSelectors: string[];
  upButtonSelectors: string[];
  downButtonSelectors: string[];
  confirmSelectors: string[];
  displaySelectors: string[];
}

// Mirrors SELECTOR_PROFILE_REGISTRY from mobile-app/src/config/selectorProfiles.ts
// trustedClick (chrome.debugger) makes nativeTap unnecessary — all profiles use it.
export const SELECTOR_PROFILES: Record<string, SelectorProfile> = {
  gameball: {
    amountSelectors:    AMOUNT_SELECTORS,
    upButtonSelectors:  UP_BUTTON_SELECTORS,
    downButtonSelectors: DOWN_BUTTON_SELECTORS,
    confirmSelectors:   CONFIRM_SELECTORS,
    displaySelectors:   DISPLAY_SELECTORS,
  },
  gameballAntiBot: {
    amountSelectors:    AMOUNT_SELECTORS,
    upButtonSelectors:  UP_BUTTON_SELECTORS,
    downButtonSelectors: DOWN_BUTTON_SELECTORS,
    confirmSelectors:   CONFIRM_SELECTORS,
    displaySelectors:   DISPLAY_SELECTORS,
  },
  gameBallLordsExch: {
    amountSelectors:    ['input[placeholder="Enter Stake"]'],
    upButtonSelectors:  ['button[data-slot="button"][data-variant="secondary"]', 'button[data-slot="button"][data-variant="default"]'],
    downButtonSelectors: ['button[data-slot="button"][data-variant="secondary"]', 'button[data-slot="button"][data-variant="default"]'],
    confirmSelectors:   [],
    displaySelectors:   [],
  },
  // bsf111.com — React/Next.js button-based numpad. Stake is a <p> driven by
  // React state; runFillOnce detects the .animate-fade-up .grid.grid-cols-3
  // numpad and simulates C (clear) + digit clicks instead of writing textContent.
  bsf111: {
    amountSelectors:    ['.animate-fade-up p.text-center.text-xl', '.animate-fade-up p.text-xl'],
    upButtonSelectors:  ['.animate-fade-up button.bg-green-500'],
    downButtonSelectors: ['.animate-fade-up button.bg-green-500'],
    confirmSelectors:   [],
    displaySelectors:   [],
  },
  // exchbet365.live (BETEXCH) — Bootstrap/jQuery site.
  // Stake: id="stakeValue"; readonly odds input excluded via :not([readonly]).
  // Place Bet: #placeBetButton for match, #placeFancyBetButton for fancy
  // (site shows the correct one based on which market the user tapped).
  betexch: {
    amountSelectors:    ['input#stakeValue', 'input.stake-input', '#placeBetSilp input.form-control:not([readonly])'],
    upButtonSelectors:  ['button#placeBetButton', 'button.placebet', 'button#placeFancyBetButton', 'button.placefancy'],
    downButtonSelectors: ['button#placeBetButton', 'button.placebet', 'button#placeFancyBetButton', 'button.placefancy'],
    confirmSelectors:   [],
    displaySelectors:   [],
  },
};

// ── Site URL-building registry ────────────────────────────────────────────────
// Defines how to build a market URL for each site domain when copy-bet needs to
// navigate a copy site to the same match.  First matching entry wins.
// Adding a new site = add one entry here; no core logic changes needed.

// Mirror copies of a single platform — identical UI, identical url shape, and
// (confirmed on a live match) identical event ids, so a market on one can be
// opened on the others by swapping the origin. Adding another copy of this
// same platform means adding its hostname here and nothing else.
const MIRROR_PLATFORM_HOSTS = ['playbro.live', '1luck.one', '1explay.live', 'anexch.vip'];

export const SITE_URL_REGISTRY: Array<{
  match: (hostname: string) => boolean;
  buildUrl: (
    origin: string,
    hostname: string,
    eventId: string,
    sourcePath: string,
    storedMarketIds: Map<string, string>
  ) => string | null;
}> = [
  {
    // sky24x7.co uses its own internal event IDs — Betfair eventId won't work here
    match: h => h === 'sky24x7.co' || h.endsWith('.sky24x7.co'),
    buildUrl: () => null,
  },
  {
    // sky-exchange.com family: query-param routing, needs marketId for fancy bet table
    match: h => h === 'sky-exchange.com' || h.endsWith('.sky-exchange.com'),
    buildUrl: (origin, hostname, eventId, sourcePath, marketIds) => {
      const srcMid = sourcePath.match(/marketId=([\d.]+)/)?.[1];
      const knownMid = srcMid ?? marketIds.get(hostname);
      return `${origin}/exchange/member/fullMarket?eventType=4&eventId=${eventId}${knownMid ? `&marketId=${knownMid}` : ''}`;
    },
  },
  {
    // skybet365.live and other skyPanel hash-routing clones
    match: h => h === 'skybet365.live' || h.endsWith('.skybet365.live'),
    buildUrl: (origin, _h, eventId) => `${origin}/#/fullmarkets/${eventId}`,
  },
  {
    // exchbet365.live (BETEXCH) — path-based routing: /inplay/{sportId}/{eventId}
    // sportId extracted from the source path; defaults to 4 (cricket).
    match: h => h === 'exchbet365.live' || h.endsWith('.exchbet365.live'),
    buildUrl: (origin, _h, eventId, sourcePath) => {
      const sportId = sourcePath.match(/\/inplay\/(\d+)\//)?.[1] ?? '4';
      return `${origin}/inplay/${sportId}/${eventId}`;
    },
  },
  {
    // gamexch.com — path-based routing: /event/{eventId}/{slug}
    // slug is optional for navigation so omitted here.
    match: h => h === 'gamexch.com' || h.endsWith('.gamexch.com'),
    buildUrl: (origin, _h, eventId) => `${origin}/event/${eventId}`,
  },
  {
    // jeetoyaaro.com — path-based routing: /event/{sportId}/{eventId}
    match: h => h === 'jeetoyaaro.com' || h.endsWith('.jeetoyaaro.com'),
    buildUrl: (origin, _h, eventId, sourcePath) => {
      const sportId = sourcePath.match(/\/event\/(\d+)\//)?.[1] ?? '4';
      return `${origin}/event/${sportId}/${eventId}`;
    },
  },
  {
    // bsf111.com — query-param routing: /user/match?match_id={eventId}
    match: h => h === 'bsf111.com' || h.endsWith('.bsf111.com'),
    buildUrl: (origin, _h, eventId) => `${origin}/user/match?match_id=${eventId}`,
  },
  {
    // cric365online.com — path-based routing: /match/{eventId}, no sportId segment
    match: h => h === 'cric365online.com' || h.endsWith('.cric365online.com'),
    buildUrl: (origin, _h, eventId) => `${origin}/match/${eventId}`,
  },
  {
    // strikerate365.com — path-based routing: /match/{sportId}/live/{eventId}
    match: h => h === 'strikerate365.com' || h.endsWith('.strikerate365.com'),
    buildUrl: (origin, _h, eventId, sourcePath) => {
      const sportId = sourcePath.match(/\/match\/(\d+)\//)?.[1] ?? '4';
      return `${origin}/match/${sportId}/live/${eventId}`;
    },
  },
  {
    // playbro.live / 1luck.one / 1explay.live / anexch.vip — four mirror copies
    // of one platform. Confirmed sharing the same event ids: all three live
    // copies served /cricket/Zimbabwe%20W%20vs%20West%20Indies%20W/4/36103490
    // for the same match, differing only in origin. Shape is
    // /cricket/{matchSlug}/{sportId}/{eventId}.
    //
    // Clicked from one of these mirrors (the normal case), the source path
    // already carries the correct slug and sportId, so they are reused
    // verbatim and only the event id is substituted — an exact rebuild.
    //
    // Clicked from a different platform there is no slug to reuse, so a
    // placeholder is used on the assumption the router keys on the trailing
    // ids. UNVERIFIED: these are SPA routes that return HTTP 200 for any path
    // (a nonsense event id returns 200 too), so slug tolerance could not be
    // confirmed without a logged-in session. If cross-platform copying to
    // these sites lands on the wrong page, this is the line to fix.
    match: h => MIRROR_PLATFORM_HOSTS.some(m => h === m || h.endsWith(`.${m}`)),
    buildUrl: (origin, _h, eventId, sourcePath) => {
      const m = sourcePath.match(/\/cricket\/([^/]+)\/(\d+)\/\d+/);
      return `${origin}/cricket/${m?.[1] ?? 'event'}/${m?.[2] ?? '4'}/${eventId}`;
    },
  },
  {
    // Default: Angular hash routing — works for allPanel, world777, newWorld,
    // noh555, radheExchange, tenExchange, lotus, iceExchange, etc.
    match: () => true,
    buildUrl: (origin, _h, eventId) => `${origin}/#/fullmarkets/${eventId}`,
  },
];

export function buildSiteMarketUrl(
  siteUrl: string,
  eventId: string,
  sourcePath: string,
  storedMarketIds: Map<string, string>
): string | null {
  try {
    const { origin, hostname } = new URL(siteUrl);
    const strategy = SITE_URL_REGISTRY.find(s => s.match(hostname));
    return strategy ? strategy.buildUrl(origin, hostname, eventId, sourcePath, storedMarketIds) : null;
  } catch {
    return null;
  }
}

export const DEFAULT_SETTINGS = {
  defaultStake: 500,
  direction: 'up' as 'up' | 'down',
  selectorKeys: { allPanel: 'gameball', skyPanel: 'gameball', lordsExchange: 'gameBallLordsExch', betexch: 'betexch', bsf111: 'bsf111' },
};

export function profileForType(urlType: string, selectorKeys: Record<string, string>): SelectorProfile {
  const key = selectorKeys[urlType] ?? selectorKeys['allPanel'] ?? 'gameball';
  return SELECTOR_PROFILES[key] ?? SELECTOR_PROFILES['gameball'];
}

// ── Native "1 Click Betting" checkbox selectors — hover-one-click prototype ────
// Shared between content.ts (watches the PARENT site's own checkbox) and
// serviceWorker.ts (enables/reads DESTINATION sites' checkboxes) so both use the
// exact same domain-specific selector. Per-domain, explicit only — never inferred
// from another domain even when the UI looks identical.
export const ONE_CLICK_CHECKBOX_SELECTORS: Record<string, string> = {
  // MUI checkbox — the input itself only carries an auto-generated JSS class
  // (unstable across builds), so scoped to the stable, human-authored wrapper
  // class instead: <div class="one-click-betting-text"><input type="checkbox">...
  // Confirmed identical DOM on vipking.site and mahakal365.com (same platform/skin).
  "www.vipking.site": '.one-click-betting-text input[type="checkbox"]',
  "www.mahakal365.com": '.one-click-betting-text input[type="checkbox"]',
  // Confirmed identical DOM on khelking.buzz too.
  "khelking.buzz": '.one-click-betting-text input[type="checkbox"]',
};

// ── Native stake-preset adapter — per-domain, confirmed DOM only ──────────────
// The site's native 1-Click mode bets whatever preset (100/500/1,000/5,000) is
// currently selected on the page, independent of our own SiteConfig.stake.
// Domains are NOT inferred from one another even when their UI looks identical —
// each entry requires its own confirmed DOM capture.
export interface StakePresetAdapter {
  itemSelector: string; // each preset's wrapper element
  selectedClass: string; // class applied to the wrapper when that preset is active
  valueSelector: string; // element (relative to wrapper) holding the numeric stake
}

export const STAKE_PRESET_ADAPTERS: Record<string, StakePresetAdapter> = {
  // Confirmed from mahakal365.com DOM: <div class="one-click-input-ctn">
  //   <div class="selected"><input class="one-click-input" value="100"></div>
  //   <div class=""><input class="one-click-input" value="500"></div> ...
  "www.mahakal365.com": {
    itemSelector: ".one-click-input-ctn > div",
    selectedClass: "selected",
    valueSelector: "input.one-click-input",
  },
  // Confirmed identical DOM on khelking.buzz too.
  "khelking.buzz": {
    itemSelector: ".one-click-input-ctn > div",
    selectedClass: "selected",
    valueSelector: "input.one-click-input",
  },
  // Confirmed identical DOM on www.vipking.site too.
  "www.vipking.site": {
    itemSelector: ".one-click-input-ctn > div",
    selectedClass: "selected",
    valueSelector: "input.one-click-input",
  },
};

