import type { SideCapture } from './sideCapture';

export interface AutomationResult {
  success: boolean;
  message: string;
  /**
   * Structured payload for scripts that report findings rather than perform an
   * action. Optional so every existing call site keeps its contract.
   *
   * Opaque by design: a union here would force every caller to narrow against
   * shapes it has nothing to do with. Each engine function knows which script
   * it ran, so it asserts its own shape and no other.
   */
  data?: unknown;
}

/**
 * What the page says about bets that are already placed.
 *
 * Phase 2 hinges on one distinction: an UNMATCHED bet can be cancelled through
 * the site's own control, a MATCHED one cannot be cancelled by anybody. Until
 * a real page is inspected we do not know which these sites produce, or
 * whether a cancel control is even rendered, so this first pass reports what
 * is actually on the page instead of assuming a shape.
 */
export interface OpenBetsReport {
  /** Containers that look like a list of placed bets. */
  candidates: Array<{
    selector: string;
    rowCount: number;
    sampleText: string;
  }>;
  /** Anything that looks like it cancels a bet. */
  cancelControls: Array<{
    selector: string;
    label: string;
    visible: boolean;
    disabled: boolean;
  }>;
  /** Occurrences of matched/unmatched wording anywhere on the page. */
  statusWords: Array<{ word: string; count: number; nearbyText: string }>;
  pageUrl: string;
}

/**
 * One bet as the site currently renders it.
 *
 * `matched` is deliberately nullable. A bet whose status we cannot read is NOT
 * the same as an unmatched one, and treating "could not tell" as "cancellable"
 * would mean firing a cancel click at a live contract. Null means unknown and
 * callers must refuse to act on it.
 */
export interface ParsedBet {
  selection: string;
  odds: number | null;
  stake: number | null;
  matched: boolean | null;
  /** Selector for this row's own cancel control, when it has one. */
  cancelSelector: string | null;
  rowText: string;
}

export interface BetSlipRead {
  selection: string;
  odds: number | null;
  /** BACK or LAY as the slip itself words it. Usually null: these slips say neither. */
  side: string | null;
  /** The BACK/LAY cell tap recorded in the page, if any. */
  sideCapture: SideCapture | null;
  /** Stake as the slip itself shows it, for cross-checking our own setting. */
  stakeOnSlip: number | null;
  /**
   * Whether the slip's price is still among those the market lists for this
   * runner. Null when the market row could not be read — which is unknown,
   * not "stale", and must not abort on its own.
   */
  priceLive: boolean | null;
  /** The prices the market currently lists, for the log. */
  marketPrices: string;
  slipText: string;
}

export interface MarketTypeRead {
  marketType: string | null;
  confidence: 'high' | 'low' | 'none';
  heading: string;
  depth: number;
}

export interface OpenBetsRead {
  bets: ParsedBet[];
  /** Whether a bets view is actually on screen right now. */
  viewOpen?: boolean;
  /** False when no recognisable bet list was found at all. */
  listFound: boolean;
  pageUrl: string;
}

export interface CancelResult {
  clicked: boolean;
  /** Re-read after the click: did the bet actually disappear? */
  verifiedGone: boolean | null;
  remaining: number;
  message: string;
}

export interface PageDebugMessage {
  source: 'cricket-page-debug';
  kind?: string;
  message?: string;
}

export interface AutomationMessage {
  source: 'cricket-signal-automation';
  requestId: string;
  success: boolean;
  message: string;
  /** Present only for the open-bets inspector. */
  data?: OpenBetsReport;
  // Set when the click script operates in native-tap mode — reports the
  // button's viewport-center in CSS px + the page's devicePixelRatio so the
  // RN side can compute absolute screen coordinates and dispatch a real
  // MotionEvent instead of a synthetic .click().
  nativeTapCoords?: { x: number; y: number; dpr: number };
}
