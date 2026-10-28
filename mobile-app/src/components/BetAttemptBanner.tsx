import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppSelector } from '../store/hooks';
import { colors, radius, spacing } from '../theme/tokens';
import { getAttemptLog, subscribeAttemptLog, logAttempt, type LogEntry } from '../utils/attemptLog';
import { reconcile, cancelIfUnmatched, type Reconciliation } from '../automation/reconcileAttempt';
import { useAppDispatch } from '../store/hooks';
import { attemptStatusSet } from '../store/betAttemptSlice';
import { describeAbort, type AbortReason } from '../automation/submissionGuard';
import { isDiagnosticMode, setDiagnosticMode } from '../config/diagnostics';

/**
 * Phase 1 status strip for an in-flight bet attempt.
 *
 * Deliberately never says "cancelled". Going offline stops OUR automation; it
 * does not retract anything the exchange may already have accepted, and the
 * wording must not imply otherwise.
 *
 * The recent log is rendered here too. The event this feature exists for
 * happens while the device is offline, which is exactly when Metro cannot
 * receive console output, so the on-device view is the only way to observe it
 * as it happens.
 */
const BetAttemptBanner: React.FC = () => {
  const attempt = useAppSelector((s) => s.betAttempt.current);
  const dispatch = useAppDispatch();
  const [log, setLog] = useState<LogEntry[]>(getAttemptLog());
  const [rec, setRec] = useState<Reconciliation | null>(null);
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [diag, setDiag] = useState(isDiagnosticMode());
  const insets = useSafeAreaInsets();

  useEffect(() => subscribeAttemptLog(() => setLog(getAttemptLog())), []);

  if (!attempt) return null;

  const interrupted = attempt.status === 'OFFLINE_ABORT_REQUESTED';
  const waiting = attempt.status === 'WAITING_TO_SUBMIT';
  const abortedBefore = attempt.status === 'ABORTED_BEFORE_SUBMISSION';

  const recent = log.slice(-8);

  // Manual rather than automatic: the read only works with the site's
  // open-bets view actually on screen, which only the user can bring up.
  const check = () => {
    if (busy) return;
    setBusy(true);
    logAttempt('reconciliation requested');
    reconcile(attempt)
      .then((r) => {
        setRec(r);
        logAttempt(`reconciled: ${r.status} \u2014 ${r.summary}`);
        dispatch(attemptStatusSet(r.status));
      })
      .finally(() => setBusy(false));
  };

  const doCancel = () => {
    if (busy || !rec) return;
    setBusy(true);
    cancelIfUnmatched(rec)
      .then((msg) => {
        logAttempt(msg);
        // Re-read rather than trusting the click: the outcome must come from
        // the page, not from our own optimism.
        return reconcile(attempt).then((r) => { setRec(r); dispatch(attemptStatusSet(r.status)); });
      })
      .finally(() => setBusy(false));
  };

  return (
    <View
      style={[styles.bar, interrupted && styles.barInterrupted, waiting && styles.barWaiting, { bottom: spacing.sm + insets.bottom }]}
      pointerEvents="box-none"
    >
      <Text style={styles.title}>
        {waiting
          ? 'Waiting before submitting\u2026 nothing sent yet'
          : abortedBefore
            ? 'Not submitted'
            : interrupted
              ? 'Bet submission interrupted'
              : attempt.status === 'PENDING' || attempt.status === 'SUBMITTED_OUTCOME_UNKNOWN'
                ? 'Submitted \u2014 outcome unknown'
                : attempt.status === 'CONFIRMED_PLACED'
                  ? 'Bet confirmed on site'
                  : 'Bet status unknown'}
      </Text>

      {/* Controls sit directly under the title. They were below the summary
          and log before, which put them off the bottom of a clipped strip and
          made them unreachable — the feature was effectively invisible. */}
      <View style={styles.row}>
        {!waiting && !abortedBefore && (
          <Pressable onPress={check} style={styles.btn} hitSlop={10} disabled={busy}>
            <Text style={styles.btnText}>{busy ? 'Working...' : 'Check bet status'}</Text>
          </Pressable>
        )}

        {rec?.cancellable && (
          <Pressable onPress={doCancel} style={[styles.btn, styles.cancelBtn]} hitSlop={10} disabled={busy}>
            <Text style={styles.btnText}>Cancel unmatched bet</Text>
          </Pressable>
        )}

        <Pressable onPress={() => setShowLog((v) => !v)} style={styles.btn} hitSlop={10}>
          <Text style={styles.btnText}>{showLog ? 'Hide log' : `Log (${log.length})`}</Text>
        </Pressable>

        {/* Shown always, so it is never ambiguous whether this build can bet. */}
        <Pressable
          onPress={() => { setDiagnosticMode(!diag); setDiag(!diag); }}
          style={[styles.btn, diag && styles.diagOn]}
          hitSlop={10}
        >
          <Text style={styles.btnText}>{diag ? 'DIAGNOSTIC (no bets)' : 'LIVE betting'}</Text>
        </Pressable>
      </View>

      {rec && <Text style={styles.summary}>{rec.summary}</Text>}
      {/* Worded so a pre-submission abort can never be mistaken for a bet that
          was placed and then cancelled: no bet exists in that case. */}
      {!rec && abortedBefore && (
        <Text style={styles.summary}>
          {attempt.abortReason
            ? describeAbort(attempt.abortReason as AbortReason)
            : 'Nothing was submitted.'}
        </Text>
      )}
      {!rec && waiting && <Text style={styles.sub}>Go offline now to stop it being sent</Text>}
      {!rec && interrupted && <Text style={styles.sub}>Status will be checked when online</Text>}

      {showLog && recent.length > 0 && (
        <ScrollView style={styles.logBox} nestedScrollEnabled>
          {recent.map((e) => (
            <Text key={`${e.at}_${e.message}`} style={styles.logLine} numberOfLines={2}>
              {e.stamp} [{e.tag === 'NETWORK' ? 'NET' : 'BET'}] {e.message}
            </Text>
          ))}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  /**
   * Anchored to the BOTTOM as an overlay, not placed in the normal flow at the
   * top of the screen.
   *
   * At the top it rendered underneath the navigation header and was invisible.
   * That was survivable while the strip was tall enough for its lower edge to
   * show, but collapsing the log made it short enough to disappear entirely —
   * along with the only controls the feature has. The bottom of this screen is
   * reliably visible, so the strip lives there and floats above the WebView.
   */
  bar: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    zIndex: 100,
    elevation: 8,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  barInterrupted: { borderColor: '#d9822b', borderWidth: 2 },
  barWaiting: { borderColor: '#1a73e8', borderWidth: 2 },
  diagOn: { borderColor: '#0a7d32', backgroundColor: '#0a7d3222' },
  title: { color: colors.textPrimary, fontWeight: '700', fontSize: 13 },
  sub: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
  btn: {
    marginTop: spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  btnText: { color: colors.textPrimary, fontSize: 11, fontWeight: '600' },
  cancelBtn: { borderColor: '#d9822b' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  summary: { color: colors.textPrimary, fontSize: 11, marginTop: spacing.sm, lineHeight: 15 },
  logBox: { maxHeight: 76, marginTop: spacing.sm },
  logLine: { color: colors.textSecondary, fontSize: 9, fontFamily: 'Courier', lineHeight: 13 },
});

export default BetAttemptBanner;
