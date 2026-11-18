import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { Direction } from '../types';

/**
 * Lifecycle of a single automated bet attempt.
 *
 * PENDING                 our injected click reached the site's Place Bet
 *                         button; the site is now running its own bet delay
 *                         and submitting to its own server.
 * OFFLINE_ABORT_REQUESTED the device went offline while PENDING. The user is
 *                         taken to have abandoned the attempt, so we stop.
 *                         This says nothing about whether the exchange
 *                         received the bet — it may well have.
 * CONFIRMED_PLACED        reserved: requires reading the site's own bet
 *                         history. Nothing sets this yet.
 * CONFIRMED_NOT_PLACED    reserved: same.
 * UNKNOWN                 terminal state for an attempt we can no longer
 *                         reason about.
 */
export type BetAttemptStatus =
  /** Held locally; NOTHING has been sent to the site yet. */
  | 'WAITING_TO_SUBMIT'
  /** The waiting window ended without submitting. No bet exists. */
  | 'ABORTED_BEFORE_SUBMISSION'
  /** The click was authorised and sent; the site's result is not yet known. */
  | 'SUBMITTED_OUTCOME_UNKNOWN'
  | 'PENDING'
  | 'OFFLINE_ABORT_REQUESTED'
  | 'CONFIRMED_PLACED'
  | 'CONFIRMED_NOT_PLACED'
  | 'UNKNOWN';

export interface BetAttempt {
  id: string;
  createdAt: number;
  status: BetAttemptStatus;
  direction: Direction;
  stake: number;
  /**
   * Timestamp of the signal this attempt was created from. Used to reject a
   * duplicate/replayed signal that maps to an attempt we have already
   * consumed, so an aborted attempt can never be resurrected.
   */
  signalTimestamp: string | null;
  /**
   * What the bet slip said at click time. Stake alone cannot identify the bet
   * afterwards — someone who always stakes the same amount produces a list of
   * indistinguishable rows, and reconciliation then has to refuse to act.
   * Null when the slip could not be read; callers must fall back to stake and
   * accept the weaker match rather than inventing one.
   */
  selection: string | null;
  odds: number | null;
  /** Market the slip belonged to when armed. Null means unidentified. */
  marketType: string | null;
  /** Identity of the WebView at arm time; a reload invalidates the attempt. */
  webViewToken: number;
  /** Why the attempt was abandoned, when it was. */
  abortReason: string | null;
  /**
   * What the page did in response to the click.
   *
   * Separate from status: the status says we authorised and dispatched a
   * click, this says whether the page reacted. A click the page ignored is
   * still a dispatched click, so the two must not be collapsed — but the user
   * must not be told "submitted" when nothing visibly happened either.
   */
  clickEffect: 'accepted' | 'no-visible-effect' | null;
}

interface BetAttemptState {
  current: BetAttempt | null;
  /**
   * Signal timestamps already consumed by an attempt, whatever its outcome.
   * Survives the attempt itself so a late duplicate cannot start a new one.
   */
  consumedSignalTimestamps: string[];
}

const initialState: BetAttemptState = {
  current: null,
  consumedSignalTimestamps: [],
};

// Bounded so a long session cannot grow this without limit.
const MAX_CONSUMED = 50;

const betAttemptSlice = createSlice({
  name: 'betAttempt',
  initialState,
  reducers: {
    attemptStarted(
      state,
      action: PayloadAction<{
        id: string;
        direction: Direction;
        stake: number;
        signalTimestamp: string | null;
        selection?: string | null;
        odds?: number | null;
        marketType?: string | null;
        webViewToken?: number;
        status?: BetAttemptStatus;
      }>,
    ) {
      const { id, direction, stake, signalTimestamp, selection, odds, marketType, webViewToken, status } =
        action.payload;
      state.current = {
        id,
        createdAt: Date.now(),
        status: status ?? 'PENDING',
        direction,
        stake,
        signalTimestamp,
        selection: selection ?? null,
        odds: odds ?? null,
        marketType: marketType ?? null,
        webViewToken: webViewToken ?? 0,
        abortReason: null,
        clickEffect: null,
      };
      if (signalTimestamp) {
        state.consumedSignalTimestamps.push(signalTimestamp);
        if (state.consumedSignalTimestamps.length > MAX_CONSUMED) {
          state.consumedSignalTimestamps.shift();
        }
      }
    },

    /**
     * Only a PENDING attempt can be aborted. Guarded in the reducer so a
     * late-arriving offline event cannot reopen an already-settled attempt.
     */
    offlineAbortRequested(state) {
      const c = state.current;
      if (!c) return;
      // Before submission, going offline means no bet was ever sent, and that
      // is a materially different claim from the post-submission case.
      if (c.status === 'WAITING_TO_SUBMIT') {
        c.status = 'ABORTED_BEFORE_SUBMISSION';
        c.abortReason = 'offline-during-window';
        return;
      }
      if (c.status === 'PENDING' || c.status === 'SUBMITTED_OUTCOME_UNKNOWN') {
        c.status = 'OFFLINE_ABORT_REQUESTED';
      }
    },

    attemptStatusSet(state, action: PayloadAction<BetAttemptStatus>) {
      if (state.current) state.current.status = action.payload;
    },

    /**
     * Abandon before anything was sent. Only a waiting attempt can be aborted
     * this way: once submitted there is no longer any claim we can make about
     * the bet not existing, and the reducer must not allow one.
     */
    abortedBeforeSubmission(state, action: PayloadAction<{ id: string; reason: string }>) {
      const c = state.current;
      if (!c || c.id !== action.payload.id) return;
      if (c.status !== 'WAITING_TO_SUBMIT') return;
      c.status = 'ABORTED_BEFORE_SUBMISSION';
      c.abortReason = action.payload.reason;
    },

    /**
     * The click was authorised and sent. Guarded on the same id and on the
     * waiting state, so a stale timer cannot mark an unrelated attempt as
     * submitted.
     */
    clickEffectRecorded(state, action: PayloadAction<{ id: string; effect: 'accepted' | 'no-visible-effect' }>) {
      const c = state.current;
      if (!c || c.id !== action.payload.id) return;
      c.clickEffect = action.payload.effect;
    },

    submissionSent(state, action: PayloadAction<{ id: string }>) {
      const c = state.current;
      if (!c || c.id !== action.payload.id) return;
      if (c.status !== 'WAITING_TO_SUBMIT') return;
      c.status = 'SUBMITTED_OUTCOME_UNKNOWN';
    },

    attemptCleared(state) {
      state.current = null;
    },
  },
});

export const {
  attemptStarted,
  offlineAbortRequested,
  attemptStatusSet,
  abortedBeforeSubmission,
  submissionSent,
  clickEffectRecorded,
  attemptCleared,
} = betAttemptSlice.actions;

export default betAttemptSlice.reducer;
