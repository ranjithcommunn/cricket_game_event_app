import { useEffect, useRef } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { useSettingsQuery } from '../api/settingsApi';
import { SELECTOR_PROFILE_REGISTRY } from '../config/selectorProfiles';
import { triggerAutomation, fillAmount } from '../automation/automationEngine';
import { setLastTriggerResult } from '../store/signalSlice';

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
    if (!lastSignal || !settings) return;

    // SignalEvent has no unique id, so dedupe on its timestamp — without
    // this, re-renders (e.g. settings refetch) would re-trigger the same
    // signal more than once.
    if (processedSignalRef.current === lastSignal.timestamp) return;
    processedSignalRef.current = lastSignal.timestamp;

    if (lastSignal.signal !== settings.direction) return;
    if (!activeType) return;

    const selectorKey = settings.selectorKeys?.[activeType];
    if (!selectorKey) {
      console.warn(`No selector key configured for Type "${activeType}"`);
      return;
    }

    const profile = SELECTOR_PROFILE_REGISTRY[selectorKey];
    if (!profile) {
      console.warn(`No selector profile registered for key "${selectorKey}"`);
      return;
    }

    triggerAutomation(profile, lastSignal.signal).then((result) => {
      dispatch(setLastTriggerResult(result));
      if (result.success) {
        console.log('Automation trigger succeeded:', result.message);
        // After the bet is placed the site resets the stake field (same DOM
        // element, value reverted to site default). Re-inject the fill script
        // so it clears stale __cricketLastSet tags and the watcher immediately
        // refills the field — ready for the next signal without waiting for
        // a full page reload.
        setTimeout(() => fillAmount(profile, settings.defaultStake), 600);
      } else {
        console.warn('Automation trigger failed:', result.message);
      }
    });
  }, [lastSignal, settings, activeType, dispatch]);
};
