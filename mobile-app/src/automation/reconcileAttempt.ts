import { readOpenBets, cancelBet } from './automationEngine';
import { logAttempt } from '../utils/attemptLog';
import type { BetAttempt, BetAttemptStatus } from '../store/betAttemptSlice';
import type { ParsedBet } from './types';

/**
 * Work out what actually happened to an interrupted attempt.
 *
 * The cardinal rule here is that NOT FINDING a bet is not evidence the bet was
 * not placed. The open-bets view may be closed, on another tab, still loading,
 * or simply rendered in a way the reader does not recognise. Reporting
 * "not placed" on that basis would tell the user their money is safe when it
 * may not be, which is the single worst thing this feature could do. Absence
 * therefore maps to UNKNOWN, and only a positive match maps to a conclusion.
 */

export interface Reconciliation {
  status: BetAttemptStatus;
  summary: string;
  /** The bet we believe belongs to this attempt, if we found one. */
  bet: ParsedBet | null;
  /** True only when the bet is unmatched AND has its own cancel control. */
  cancellable: boolean;
}

/** Stakes render as "100", "100.00", "1,000" — compare numerically, with tolerance. */
const stakeMatches = (bet: ParsedBet, stake: number): boolean =>
  bet.stake != null && Math.abs(bet.stake - stake) < 0.01;

/** Odds move between placing and reading; allow a tick either way. */
const oddsMatches = (bet: ParsedBet, odds: number | null): boolean =>
  odds == null || bet.odds == null || Math.abs(bet.odds - odds) < 0.06;

/** Loose containment both ways: the row and the slip rarely word it identically. */
const selectionMatches = (bet: ParsedBet, selection: string | null): boolean => {
  if (!selection) return true;
  const a = selection.toLowerCase().replace(/[^a-z ]/g, '').trim();
  const b = (bet.selection + ' ' + bet.rowText).toLowerCase();
  if (!a) return true;
  // Match on the longest word, which is the distinguishing one ("bangladesh").
  const word = a.split(/\s+/).sort((x, y) => y.length - x.length)[0] ?? '';
  return word.length >= 4 ? b.includes(word) : b.includes(a);
};

export const reconcile = async (attempt: BetAttempt): Promise<Reconciliation> => {
  const result = await readOpenBets();
  const read = result.data as { bets: ParsedBet[]; listFound: boolean; viewOpen?: boolean } | undefined;

  if (!result.success || !read) {
    return {
      status: 'UNKNOWN',
      summary: `Could not read the bet list (${result.message}). Check the site directly.`,
      bet: null,
      cancellable: false,
    };
  }

  if (!read.viewOpen) {
    // Nothing that looks like a bets view is rendered, so there is nothing to
    // conclude from. Saying "not placed" here would be plainly wrong.
    return {
      status: 'UNKNOWN',
      summary: 'Open the site\u2019s OPEN BETS view first, then tap Check bet status again.',
      bet: null,
      cancellable: false,
    };
  }

  if (!read.listFound || read.bets.length === 0) {
    // No list on screen tells us about the page, not about the bet.
    return {
      status: 'UNKNOWN',
      summary: 'No bet list visible. Open the site’s open-bets view and scan again.',
      bet: null,
      cancellable: false,
    };
  }

  // Narrow progressively: stake, then what was actually bet on. Stake alone
  // cannot separate bets from someone who always stakes the same amount, which
  // is what forced reconciliation to abstain on the first real device run.
  const byStake = read.bets.filter((b) => stakeMatches(b, attempt.stake));
  const byFingerprint = byStake.filter(
    (b) => selectionMatches(b, attempt.selection) && oddsMatches(b, attempt.odds),
  );
  // Only accept the narrower set if it actually resolved something; falling
  // back keeps a failed slip read from hiding a bet we did find.
  const candidates = byFingerprint.length > 0 && byFingerprint.length < byStake.length
    ? byFingerprint
    : byStake;
  const narrowed = candidates !== byStake;

  if (candidates.length === 0) {
    return {
      status: 'UNKNOWN',
      summary: `Read ${read.bets.length} bet(s), none with a stake of ${attempt.stake}. This does NOT mean the bet was rejected — verify on the site.`,
      bet: null,
      cancellable: false,
    };
  }

  // More than one bet at the same stake: we cannot tell which is ours, and
  // acting on the wrong one would cancel a bet the user meant to keep.
  if (candidates.length > 1) {
    return {
      status: 'CONFIRMED_PLACED',
      summary: `${candidates.length} bets found at stake ${attempt.stake} — cannot tell which is this attempt. Not offering cancel.`,
      bet: candidates[0] ?? null,
      cancellable: false,
    };
  }

  const bet = candidates[0]!;
  const how = narrowed ? 'matched on selection and odds' : 'matched on stake only';
  const cancellable = bet.matched === false && !!bet.cancelSelector;

  if (bet.matched === true) {
    return {
      status: 'CONFIRMED_PLACED',
      summary: `Bet is MATCHED at ${bet.odds ?? '?'} for ${bet.stake} (${how}). A matched bet cannot be cancelled.`,
      bet,
      cancellable: false,
    };
  }

  if (bet.matched === false) {
    return {
      status: 'CONFIRMED_PLACED',
      summary: cancellable
        ? `Bet is UNMATCHED at ${bet.odds ?? '?'} for ${bet.stake}. It can be cancelled.`
        : `Bet is UNMATCHED at ${bet.odds ?? '?'} for ${bet.stake}, but no cancel control was found on its row.`,
      bet,
      cancellable,
    };
  }

  // Status unreadable. Confirmed present, but we must not guess at matched.
  //
  // mahakal365's open-bets list has no status column and no per-row cancel
  // control, so this is the normal outcome there rather than a parsing
  // failure, and the wording should not suggest the bet might yet be pulled.
  const noControl = !bet.cancelSelector;
  return {
    status: 'CONFIRMED_PLACED',
    summary:
      `Bet is PLACED: ${bet.selection || 'selection unknown'} at ${bet.odds ?? '?'} for ${bet.stake} (${how}). ` +
      (noControl
        ? 'This site lists no status and offers no cancel control, so it cannot be cancelled from here.'
        : 'Matched status not shown, so cancel is not offered.'),
    bet,
    cancellable: false,
  };
};

/**
 * Cancel a bet reconciliation has established is unmatched.
 *
 * Refuses anything else. The guard is repeated here rather than trusted from
 * the caller because a wrong cancel click is irreversible and the cost of the
 * extra check is nothing.
 */
export const cancelIfUnmatched = async (rec: Reconciliation): Promise<string> => {
  if (!rec.cancellable || !rec.bet?.cancelSelector) {
    const why = rec.bet?.matched === true ? 'bet is matched' : 'not established as unmatched';
    logAttempt(`cancel refused: ${why}`);
    return `Cancel refused — ${why}.`;
  }

  logAttempt(`cancel requested for ${rec.bet.selection}`);
  const result = await cancelBet(rec.bet.cancelSelector);
  const data = result.data as { verifiedGone: boolean | null; remaining: number } | undefined;

  if (data?.verifiedGone === true) {
    logAttempt('cancel VERIFIED — row removed');
    return 'Cancelled — the bet is no longer listed.';
  }

  // The click happened but the bet is still there. Never report this as done.
  logAttempt(`cancel NOT verified: ${result.message}`);
  return `Cancel not confirmed — the bet is still listed. ${result.message}`;
};
