/**
 * Pre-submission guard.
 *
 * Holds a bet for a local waiting window BEFORE anything is sent to the site,
 * so losing connectivity during that window prevents submission outright
 * rather than hoping to interrupt it afterwards. Device testing established
 * that going offline AFTER the click does not stop the exchange accepting the
 * bet, so the only window we actually control is the one before it.
 *
 * Deliberately free of React and React Native imports: every decision here is
 * a pure function of inputs, so the race conditions can be tested directly
 * instead of through a rendered component and a real network stack.
 */

export type Connectivity = 'online' | 'offline' | 'unknown';

export type GuardOutcome =
  | { decision: 'submit' }
  | { decision: 'abort'; reason: AbortReason };

export type AbortReason =
  | 'offline-during-window'
  | 'connectivity-unknown'
  | 'attempt-superseded'
  | 'attempt-not-waiting'
  | 'webview-changed'
  | 'selection-changed'
  | 'odds-changed'
  | 'stake-changed'
  | 'market-type-unknown'
  | 'side-changed'
  | 'side-unknown'
  | 'slip-unreadable'
  | 'price-no-longer-offered'
  | 'diagnostic-mode'
  | 'window-expired';

/** What the slip said when the attempt was created. */
export interface SubmissionFingerprint {
  selection: string | null;
  odds: number | null;
  stake: number;
  marketType: string | null;
  /** BACK or LAY. Null when the slip did not state it unambiguously. */
  side: string | null;
  /** False when the market no longer lists the slip's price. Null = unknown. */
  priceLive?: boolean | null;
}

export interface FinalCheckInput {
  /** Attempt this timer belongs to. */
  attemptId: string;
  /** Attempt the store currently considers live; null when none. */
  liveAttemptId: string | null;
  /** Status the store currently holds for the live attempt. */
  liveStatus: string | null;
  connectivity: Connectivity;
  /** WebView identity at arm time vs now — a reload changes it. */
  webViewTokenAtArm: number;
  webViewTokenNow: number;
  /** Fingerprint at arm time, and what the slip says right now. */
  armed: SubmissionFingerprint;
  current: SubmissionFingerprint | null;
  /** Elapsed ms since the attempt was armed. */
  elapsedMs: number;
  windowMs: number;
  /** When true the guard never authorises a click, whatever else holds. */
  diagnosticMode?: boolean;
  /** How long past the window an attempt may still fire before it is stale. */
  graceMs: number;
}

/**
 * Odds must match EXACTLY.
 *
 * A tolerance was allowed previously on the grounds that the price drifts a
 * tick between arming and submitting. That is true, but a drifted price is a
 * different bet from the one the user was shown, and accepting it means
 * submitting at odds nobody approved. The epsilon below is for float
 * representation only — 5.6 parsed twice — not a tolerance band.
 */
const FLOAT_EPSILON = 1e-9;

const sameSelection = (a: string | null, b: string | null): boolean => {
  if (a == null || b == null) return a === b;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  return norm(a) === norm(b);
};

/**
 * The single decision point, evaluated immediately before the click.
 *
 * Every branch that cannot positively establish safety returns abort. There is
 * no default-submit path: an unexpected combination of inputs results in no
 * bet, never in a bet placed on an assumption.
 */
export const decideSubmission = (input: FinalCheckInput): GuardOutcome => {
  // 1. Stale or superseded timer. A timer from a previous attempt must never
  //    reach the click, no matter what state that attempt ended in.
  if (input.liveAttemptId !== input.attemptId) {
    return { decision: 'abort', reason: 'attempt-superseded' };
  }
  if (input.liveStatus !== 'WAITING_TO_SUBMIT') {
    return { decision: 'abort', reason: 'attempt-not-waiting' };
  }

  // 2. Expiry. A remount loses the timer; a later one must not resurrect it.
  if (input.elapsedMs > input.windowMs + input.graceMs) {
    return { decision: 'abort', reason: 'window-expired' };
  }

  // 3. Connectivity, re-checked here rather than when the timer was set, so an
  //    offline event landing on the boundary is caught. Unknown fails closed:
  //    "we could not confirm" is not "online".
  if (input.connectivity === 'offline') {
    return { decision: 'abort', reason: 'offline-during-window' };
  }
  if (input.connectivity !== 'online') {
    return { decision: 'abort', reason: 'connectivity-unknown' };
  }

  // 4. A reloaded or remounted WebView is not the page we armed against.
  if (input.webViewTokenAtArm !== input.webViewTokenNow) {
    return { decision: 'abort', reason: 'webview-changed' };
  }

  // 5. Revalidate the bet itself. If the slip cannot be read we cannot confirm
  //    we would be submitting the same bet, so we do not submit at all.
  if (!input.current) {
    return { decision: 'abort', reason: 'slip-unreadable' };
  }
  if (!sameSelection(input.armed.selection, input.current.selection)) {
    return { decision: 'abort', reason: 'selection-changed' };
  }
  if (
    input.armed.odds != null &&
    input.current.odds != null &&
    Math.abs(input.armed.odds - input.current.odds) > FLOAT_EPSILON
  ) {
    return { decision: 'abort', reason: 'odds-changed' };
  }
  // A null on either side means the price could not be read, which is not the
  // same as "unchanged" and must not pass.
  if ((input.armed.odds == null) !== (input.current.odds == null)) {
    return { decision: 'abort', reason: 'odds-changed' };
  }
  if (input.armed.odds == null || input.current.odds == null) {
    return { decision: 'abort', reason: 'odds-changed' };
  }
  if (Math.abs(input.armed.stake - input.current.stake) > 0.001) {
    return { decision: 'abort', reason: 'stake-changed' };
  }

  // Side must be known on both readings and identical. An unknown side is not
  // a match: revalidating a lay bet against a back bet would pass every other
  // check while betting the opposite way.
  if (!input.armed.side || !input.current.side) {
    return { decision: 'abort', reason: 'side-unknown' };
  }
  if (input.armed.side !== input.current.side) {
    return { decision: 'abort', reason: 'side-changed' };
  }

  // 6. The market must still be offering the slip's price.
  //
  // Only an explicit false aborts. A market row we could not read is unknown,
  // and treating unknown as stale would refuse every bet on any layout the
  // reader does not recognise.
  if (input.current.priceLive === false) {
    return { decision: 'abort', reason: 'price-no-longer-offered' };
  }

  // 7. Market type must be known and unchanged. The app cannot currently tell
  //    Match Odds from Bookmaker/Fancy on every site, and this guard is only
  //    safe for the market it was specified against.
  if (!input.armed.marketType || !input.current.marketType) {
    return { decision: 'abort', reason: 'market-type-unknown' };
  }
  if (input.armed.marketType !== input.current.marketType) {
    return { decision: 'abort', reason: 'market-type-unknown' };
  }

  // Checked last on purpose: everything above still runs, so a diagnostic run
  // exercises and reports the real decision path rather than short-circuiting
  // at the top and proving nothing.
  if (input.diagnosticMode) {
    return { decision: 'abort', reason: 'diagnostic-mode' };
  }

  return { decision: 'submit' };
};

/** Human-readable reason, for the banner and the log. */
export const describeAbort = (reason: AbortReason): string =>
  ({
    'offline-during-window': 'Device went offline before the bet was sent — nothing was submitted.',
    'connectivity-unknown': 'Connectivity could not be confirmed — nothing was submitted.',
    'attempt-superseded': 'A newer attempt replaced this one — nothing was submitted.',
    'attempt-not-waiting': 'Attempt was no longer waiting — nothing was submitted.',
    'webview-changed': 'The page reloaded during the wait — nothing was submitted.',
    'selection-changed': 'The selection changed during the wait — nothing was submitted.',
    'odds-changed': 'The odds changed during the wait — nothing was submitted.',
    'stake-changed': 'The stake changed during the wait — nothing was submitted.',
    'market-type-unknown': 'Market type could not be confirmed — nothing was submitted.',
    'side-changed': 'Back/Lay side changed during the wait — nothing was submitted.',
    'side-unknown': 'Back/Lay side could not be confirmed — nothing was submitted.',
    'price-no-longer-offered': 'The market moved — that price is no longer offered, so the bet was not sent.',
    'diagnostic-mode': 'Diagnostic mode: all checks passed, but no bet is ever submitted.',
    'slip-unreadable': 'The bet slip could not be re-read — nothing was submitted.',
    'window-expired': 'The waiting window lapsed — nothing was submitted.',
  })[reason];
