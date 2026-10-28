import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppSelector } from '../store/hooks';
import { colors, radius, spacing } from '../theme/tokens';
import { getAttemptLog, subscribeAttemptLog, logAttempt, type LogEntry } from '../utils/attemptLog';
import { reconcile, cancelIfUnmatched, type Reconciliation } from '../automation/reconcileAttempt';
import { useAppDispatch } from '../store/hooks';
import { attemptStatusSet } from '../store/betAttemptSlice';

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
  const insets = useSafeAreaInsets();

  useEffect(() => subscribeAttemptLog(() => setLog(getAttemptLog())), []);

  if (!attempt) return null;

  const interrupted = attempt.status === 'OFFLINE_ABORT_REQUESTED';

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
    <View style={[styles.bar, interrupted && styles.barInterrupted, { marginTop: insets.top > 0 ? 0 : spacing.sm }]}>
      <Text style={styles.title}>
        {interrupted
          ? 'Bet submission interrupted'
          : attempt.status === 'PENDING'
            ? 'Match Odds bet pending...'
            : attempt.status === 'CONFIRMED_PLACED'
              ? 'Bet confirmed on site'
              : 'Bet status unknown'}
      </Text>

      {/* Controls sit directly under the title. They were below the summary
          and log before, which put them off the bottom of a clipped strip and
          made them unreachable — the feature was effectively invisible. */}
      <View style={styles.row}>
        <Pressable onPress={check} style={styles.btn} hitSlop={10} disabled={busy}>
          <Text style={styles.btnText}>{busy ? 'Working...' : 'Check bet status'}</Text>
        </Pressable>

        {rec?.cancellable && (
          <Pressable onPress={doCancel} style={[styles.btn, styles.cancelBtn]} hitSlop={10} disabled={busy}>
            <Text style={styles.btnText}>Cancel unmatched bet</Text>
          </Pressable>
        )}

        <Pressable onPress={() => setShowLog((v) => !v)} style={styles.btn} hitSlop={10}>
          <Text style={styles.btnText}>{showLog ? 'Hide log' : `Log (${log.length})`}</Text>
        </Pressable>
      </View>

      {rec && <Text style={styles.summary}>{rec.summary}</Text>}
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
  bar: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
    margin: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  barInterrupted: { borderColor: '#d9822b', borderWidth: 2 },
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
