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
      }>,
    ) {
      const { id, direction, stake, signalTimestamp, selection, odds } = action.payload;
      state.current = {
        id,
        createdAt: Date.now(),
        status: 'PENDING',
        direction,
        stake,
        signalTimestamp,
        selection: selection ?? null,
        odds: odds ?? null,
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
      if (state.current?.status === 'PENDING') {
        state.current.status = 'OFFLINE_ABORT_REQUESTED';
      }
    },

    attemptStatusSet(state, action: PayloadAction<BetAttemptStatus>) {
      if (state.current) state.current.status = action.payload;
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
  attemptCleared,
} = betAttemptSlice.actions;

export default betAttemptSlice.reducer;
