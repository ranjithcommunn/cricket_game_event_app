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

export const reconcile = async (attempt: BetAttempt): Promise<Reconciliation> => {
  const result = await readOpenBets();
  const read = result.data as { bets: ParsedBet[]; listFound: boolean } | undefined;

  if (!result.success || !read) {
    return {
      status: 'UNKNOWN',
      summary: `Could not read the bet list (${result.message}). Check the site directly.`,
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

  const candidates = read.bets.filter((b) => stakeMatches(b, attempt.stake));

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
  const cancellable = bet.matched === false && !!bet.cancelSelector;

  if (bet.matched === true) {
    return {
      status: 'CONFIRMED_PLACED',
      summary: `Bet is MATCHED at ${bet.odds ?? '?'} for ${bet.stake}. A matched bet cannot be cancelled.`,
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
  return {
    status: 'CONFIRMED_PLACED',
    summary: `Bet found for ${bet.stake}, but its matched/unmatched status could not be read. Not offering cancel.`,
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
