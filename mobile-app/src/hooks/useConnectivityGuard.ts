import { useEffect, useRef } from 'react';
import NetInfo, { NetInfoState } from '@react-native-community/netinfo';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { offlineAbortRequested } from '../store/betAttemptSlice';
import { logAttempt, logNetwork, flushAttemptLogToConsole } from '../utils/attemptLog';

/**
 * Real device connectivity, deliberately NOT the socket's isConnected flag —
 * that only reports whether our Socket.IO session is up, which can be down
 * while the device is perfectly online (and briefly up while it is not).
 *
 * isInternetReachable is preferred over isConnected because Android reports a
 * connected interface for a Wi-Fi network with no route out. It is nullable
 * while the reachability probe is still in flight, and that null is treated as
 * "not yet known" rather than offline, so a probe in progress at startup does
 * not abort a live attempt.
 */
const isOnline = (state: NetInfoState): boolean | null => {
  if (state.isConnected === false) return false;
  if (state.isInternetReachable === null || state.isInternetReachable === undefined) {
    return state.isConnected === true ? null : false;
  }
  return state.isInternetReachable;
};

export const useConnectivityGuard = (): void => {
  const dispatch = useAppDispatch();
  const attempt = useAppSelector((s) => s.betAttempt.current);

  // Read the live attempt inside the NetInfo callback without resubscribing on
  // every status change — resubscribing would drop transitions.
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;

  const wasOnlineRef = useRef<boolean | null>(null);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = isOnline(state);
      if (online === null) return; // reachability still unknown — no transition

      const wasOnline = wasOnlineRef.current;
      if (wasOnline === online) return; // no edge, ignore repeats
      wasOnlineRef.current = online;

      if (!online) {
        logNetwork('OFFLINE');
        const current = attemptRef.current;
        if (current && current.status === 'PENDING') {
          dispatch(offlineAbortRequested());
          logAttempt(`attempt=${current.id} OFFLINE_ABORT_REQUESTED`);
        }
        return;
      }

      logNetwork('ONLINE');
      // Metro was unreachable for everything logged above; replay it now.
      flushAttemptLogToConsole();
      const current = attemptRef.current;
      if (current && current.status === 'OFFLINE_ABORT_REQUESTED') {
        // Deliberately does NOT resolve the attempt. The exchange may have
        // received the bet before connectivity dropped; only its own bet
        // history can settle that, which Phase 1 does not read.
        logAttempt('previous attempt requires reconciliation');
      }
    });

    return unsubscribe;
  }, [dispatch]);
};
