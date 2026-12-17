import { useEffect, useRef } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { useSettingsQuery } from '../api/settingsApi';
import { SELECTOR_PROFILE_REGISTRY } from '../config/selectorProfiles';
import { DEFAULT_SELECTOR_KEYS } from '../config/types';
import { triggerAutomation, fillAmount } from '../automation/automationEngine';
import { setLastTriggerResult } from '../store/signalSlice';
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

    // trim(): the Settings field is free text, and a trailing space saved
    // against a Type produced `no profile for key "gameball "` - a lookup
    // miss that reads like a missing profile rather than a stray character.
    // Trimming on read also repairs values already stored that way, which a
    // fix on the save path alone would not.
    // Fall back to the Type's known key when the user has not set one.
    // Users were leaving these blank and losing every bet to a silent skip,
    // having no way to know what string belonged there - it is a developer
    // constant that leaked into the UI. An explicit setting still wins.
    const selectorKey =
      settings.selectorKeys?.[activeType]?.trim() || DEFAULT_SELECTOR_KEYS[activeType];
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

    triggerAutomation(profile, lastSignal.signal, settings.defaultStake).then((result) => {
      dispatch(setLastTriggerResult(result));
      if (result.success) {
        console.log('Automation trigger succeeded:', result.message);
        api.post('/bets/report', { stake: settings.defaultStake, direction: lastSignal.signal }).catch(() => {});
        setTimeout(() => fillAmount(profile, settings.defaultStake), 600);
      } else {
        console.warn('Automation trigger failed:', result.message);
      }
    });
  }, [lastSignal, settings, activeType, dispatch]);
};
