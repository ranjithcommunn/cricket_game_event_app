/**
 * Deciding whether a captured BACK/LAY tap may be trusted for the bet that is
 * now on the slip.
 *
 * Kept as a pure function, separate from the injected script that does the
 * capturing, so the staleness and mismatch rules can be tested directly.
 *
 * The governing rule: a capture is evidence about ONE tap. It may only be used
 * for a slip that demonstrably came from that same tap. Anything else —
 * a different runner, a different price, an old capture, no capture — leaves
 * the side UNKNOWN, and the guard then refuses to submit. Guessing here is
 * worse than refusing, because the wrong answer is a bet in the opposite
 * direction.
 */

export interface SideCapture {
  side: string;
  via: string;
  selection: string;
  odds: number | null;
  at: number;
  /** What the DOM actually said, for auditing a side that looks wrong. */
  debug?: { tapped: string; matchedOn: string; chain: string };
}

export interface SlipForSide {
  selection: string | null;
  odds: number | null;
}

/**
 * A capture older than this cannot be assumed to belong to the open slip.
 *
 * Generous enough to cover a user reading the slip before the window runs,
 * but short enough that a tap from an earlier, abandoned bet cannot be picked
 * up by a later one.
 */
export const CAPTURE_MAX_AGE_MS = 120_000;

export type SideResolution =
  | { side: string; via: string }
  | { side: null; reason: SideUnknownReason };

export type SideUnknownReason =
  | 'no-capture'
  | 'selection-implausible'
  | 'capture-stale'
  | 'selection-mismatch'
  | 'odds-mismatch'
  | 'slip-incomplete'
  | 'capture-incomplete';

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * A captured selection must look like a runner, not like the numbers beside
 * it. The first device run recorded "1868K" — a volume — as the selection,
 * which would never match any slip.
 *
 * Checked here as well as in the page so a regression in the in-page
 * extractor cannot quietly produce a capture that is then trusted: this is
 * the layer that decides whether a side may be acted on.
 */
const plausibleSelection = (t: string): boolean => {
  const s = t.trim();
  if (s.length < 3 || s.length > 60) return false;
  if (/^[+-]?[\d.,]+\s*[KkMm]?$/.test(s)) return false;
  if ((s.match(/[A-Za-z]/g) || []).length < 3) return false;
  if (/^(back|lay|odds|stake|market|min|max)$/i.test(s)) return false;
  return true;
};

/**
 * Loose containment, because the slip and the odds cell word the same runner
 * differently: a cell may read "West Indies" where the slip reads
 * "Bangladesh v West Indies West Indies". Requiring equality would reject
 * every genuine match; requiring only overlap would accept "West Indies"
 * against "West Indies A". Containment either way is the workable middle.
 */
const selectionsAgree = (a: string, b: string): boolean => {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
};

export const resolveCapturedSide = (
  capture: SideCapture | null | undefined,
  slip: SlipForSide,
  nowMs: number,
): SideResolution => {
  if (!capture) return { side: null, reason: 'no-capture' };
  if (!capture.side || !capture.selection) return { side: null, reason: 'capture-incomplete' };

  // Navigation and reload drop the capture with the page, but a slip left open
  // for a long time would otherwise still match an old tap.
  if (nowMs - capture.at > CAPTURE_MAX_AGE_MS) return { side: null, reason: 'capture-stale' };

  if (!plausibleSelection(capture.selection)) {
    return { side: null, reason: 'selection-implausible' };
  }
  if (!slip.selection) return { side: null, reason: 'slip-incomplete' };
  if (!selectionsAgree(capture.selection, slip.selection)) {
    return { side: null, reason: 'selection-mismatch' };
  }

  // Price ties the capture to this specific offer. Tapping a different cell on
  // the same runner — the other side, or a different depth — changes the price,
  // so this is what catches a switch between BACK and LAY on one runner.
  if (capture.odds == null || slip.odds == null) return { side: null, reason: 'odds-mismatch' };
  if (Math.abs(capture.odds - slip.odds) > 1e-9) return { side: null, reason: 'odds-mismatch' };

  return { side: capture.side, via: capture.via };
};

export const describeSideUnknown = (reason: SideUnknownReason): string =>
  ({
    'no-capture': 'no Back/Lay tap was recorded for this slip',
    'selection-implausible': 'the recorded tap did not capture a runner name (likely a price or volume)',
    'capture-stale': 'the recorded Back/Lay tap is too old to belong to this slip',
    'selection-mismatch': 'the recorded tap was on a different selection',
    'odds-mismatch': 'the recorded tap was at a different price',
    'slip-incomplete': 'the slip did not state its selection',
    'capture-incomplete': 'the recorded tap was missing its side or selection',
  })[reason];
