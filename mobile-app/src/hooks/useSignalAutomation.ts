import { useEffect, useRef } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { useSettingsQuery } from '../api/settingsApi';
import { SELECTOR_PROFILE_REGISTRY } from '../config/selectorProfiles';
import { fillAmount } from '../automation/automationEngine';
import { getWebViewToken } from '../automation/webviewRefRegistry';
import { scheduleSubmission, readFingerprint, currentConnectivity, SUBMISSION_WINDOW_MS } from './usePreSubmissionGuard';
import { setLastTriggerResult } from '../store/signalSlice';
import { attemptStarted, abortedBeforeSubmission } from '../store/betAttemptSlice';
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
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

    // Nothing is sent yet. The attempt is armed and held for a local waiting
    // window; only if every check still holds when it elapses is the click
    // authorised. Going offline AFTER the click does not stop the exchange
    // accepting the bet, so the window before it is the only one we control.
    // One attempt at a time. The second signal is rejected rather than allowed
    // to supersede the first: superseding would silently abandon an attempt the
    // user is already watching count down.
    const live = store.getState().betAttempt.current;
    if (live && (live.status === 'WAITING_TO_SUBMIT' || live.status === 'SUBMITTED_OUTCOME_UNKNOWN')) {
      logAttempt(`signal ignored — attempt ${live.id} is still ${live.status}`);
      return;
    }

    const attemptId = `att_${Date.now()}`;
    const armedAt = Date.now();
    const webViewTokenAtArm = getWebViewToken();

    (async () => {
      const connectivity = await currentConnectivity();
      const armed = await readFingerprint(settings.defaultStake, 'arm').catch(() => null);

      // Consume the signal here, at arming, not at the click. A duplicate or
      // replayed signal arriving during the window must not start a second
      // attempt, and an aborted attempt must never be resurrected.
      dispatch(
        attemptStarted({
          id: attemptId,
          direction: lastSignal.signal,
          stake: settings.defaultStake,
          signalTimestamp: lastSignal.timestamp,
          selection: armed?.selection ?? null,
          odds: armed?.odds ?? null,
          marketType: armed?.marketType ?? null,
          webViewToken: webViewTokenAtArm,
          status: 'WAITING_TO_SUBMIT',
        }),
      );
      logAttempt(`attempt=${attemptId} WAITING_TO_SUBMIT (${SUBMISSION_WINDOW_MS}ms)`);

      // Fail closed at arm time too, so an attempt that can never pass its
      // final check does not sit pretending to wait.
      if (connectivity !== 'online' || !armed || !armed.marketType) {
        const reason = connectivity !== 'online'
          ? (connectivity === 'offline' ? 'offline-during-window' : 'connectivity-unknown')
          : !armed ? 'slip-unreadable' : 'market-type-unknown';
        logAttempt(`attempt=${attemptId} ABORTED_BEFORE_SUBMISSION (${reason}) at arm`);
        dispatch(abortedBeforeSubmission({ id: attemptId, reason }));
        return;
      }

      timerRef.current = scheduleSubmission({
        attemptId,
        profile,
        direction: lastSignal.signal,
        stake: settings.defaultStake,
        armed,
        webViewTokenAtArm,
        armedAt,
        pageUrl: store.getState().activeWebView.activeUrl ?? null,
        onSubmitted: () => {
          dispatch(setLastTriggerResult({ success: true, message: 'submitted after waiting window' }));
          api.post('/bets/report', { stake: settings.defaultStake, direction: lastSignal.signal }).catch(() => {});
          setTimeout(() => {
            const st = store.getState().betAttempt.current?.status;
            if (st === 'OFFLINE_ABORT_REQUESTED' || st === 'ABORTED_BEFORE_SUBMISSION') {
              logAttempt('abort requested — skipping stake re-arm');
              return;
            }
            fillAmount(profile, settings.defaultStake);
          }, 600);
        },
      });
    })();
  }, [lastSignal, settings, activeType, dispatch]);

  // Clear any armed timer on unmount. Belt and braces: the decision itself
  // refuses a superseded or stale attempt whether or not its timer survived.
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );
};
