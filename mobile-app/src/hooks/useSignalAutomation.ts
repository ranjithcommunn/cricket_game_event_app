import { useEffect, useRef } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { useSettingsQuery } from '../api/settingsApi';
import { SELECTOR_PROFILE_REGISTRY } from '../config/selectorProfiles';
import { triggerAutomation, fillAmount, readBetSlip } from '../automation/automationEngine';
import type { BetSlipRead, AutomationResult } from '../automation/types';
import { setLastTriggerResult } from '../store/signalSlice';
import { attemptStarted } from '../store/betAttemptSlice';
import { store } from '../store/store';
import { logAttempt } from '../utils/attemptLog';
import { api } from '../config/api';

/**
 * Core trigger logic from PRD §2.5: on every incoming signal, check it
 * against the user's configured Direction. No-op if it doesn't match, if no
 * WebView is open, or if the active Type has no selector key/profile
 * configured — never throws, never blocks the UI.
 */
export const useSignalAutomation = (): void => {
  const dispatch = useAppDispatch();
  const lastSignal = useAppSelector((state) => state.signal.lastSignal);
  const { activeType } = useAppSelector((state) => state.activeWebView);
  const { data: settings } = useSettingsQuery();
  const processedSignalRef = useRef<string | null>(null);

  useEffect(() => {
    if (!lastSignal || !settings) {
      console.log('[SIG] no lastSignal or settings yet');
      return;
    }

    // SignalEvent has no unique id, so dedupe on its timestamp — without
    // this, re-renders (e.g. settings refetch) would re-trigger the same
    // signal more than once.
    if (processedSignalRef.current === lastSignal.timestamp) return;

    // Second, stronger guard: a signal already consumed by an attempt must
    // never start another one, even after a remount clears the ref above.
    // This is what stops an aborted attempt being resurrected by a duplicate
    // or replayed admin signal.
    if (
      store.getState().betAttempt.consumedSignalTimestamps.includes(lastSignal.timestamp)
    ) {
      logAttempt(`signal ${lastSignal.timestamp} already consumed — not re-firing`);
      return;
    }

    processedSignalRef.current = lastSignal.timestamp;

    console.log('[SIG] signal received → direction:', lastSignal.signal, '| configured direction:', settings.direction, '| activeType:', activeType);

    if (lastSignal.signal !== settings.direction) {
      console.warn('[SIG] direction mismatch — skipping');
      return;
    }
    if (!activeType) {
      console.warn('[SIG] no active WebView type — skipping');
      return;
    }

    const selectorKey = settings.selectorKeys?.[activeType];
    if (!selectorKey) {
      console.warn(`[SIG] no selector key for type "${activeType}" — skipping`);
      return;
    }

    const profile = SELECTOR_PROFILE_REGISTRY[selectorKey];
    if (!profile) {
      console.warn(`[SIG] no profile for key "${selectorKey}" — skipping`);
      return;
    }

    console.log('[SIG] firing automation → type:', activeType, '| selectorKey:', selectorKey);

    // Read the slip BEFORE clicking: most sites clear it once the bet is away,
    // and without it the attempt can only be identified by stake.
    readBetSlip()
      .then((slipRes: AutomationResult) => (slipRes.success ? (slipRes.data as BetSlipRead) : null))
      .catch(() => null)
      .then((slip: BetSlipRead | null) =>
    triggerAutomation(profile, lastSignal.signal, settings.defaultStake).then((result) => {
      dispatch(setLastTriggerResult(result));
      if (result.success) {
        console.log('Automation trigger succeeded:', result.message);

        // The injected click has reached the site's Place Bet button, so the
        // site is now running its own bet delay and submitting to its own
        // server. That window is what the offline guard protects.
        const attemptId = `att_${Date.now()}`;
        logAttempt('PLACE_CLICK_SENT');
        dispatch(
          attemptStarted({
            id: attemptId,
            direction: lastSignal.signal,
            stake: settings.defaultStake,
            signalTimestamp: lastSignal.timestamp,
            selection: slip?.selection ?? null,
            odds: slip?.odds ?? null,
          }),
        );
        logAttempt(`attempt=${attemptId} PENDING`);

        api.post('/bets/report', { stake: settings.defaultStake, direction: lastSignal.signal }).catch(() => {});

        // Re-arm the stake watcher for the next bet — but not if the user has
        // already gone offline on this attempt, since touching the page then
        // would work against an abandoned attempt.
        setTimeout(() => {
          if (store.getState().betAttempt.current?.status === 'OFFLINE_ABORT_REQUESTED') {
            logAttempt('abort requested — skipping stake re-arm');
            return;
          }
          fillAmount(profile, settings.defaultStake);
        }, 600);
      } else {
        console.warn('Automation trigger failed:', result.message);
      }
    }));
  }, [lastSignal, settings, activeType, dispatch]);
};
