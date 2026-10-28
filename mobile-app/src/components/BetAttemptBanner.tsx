import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useAppSelector } from '../store/hooks';
import { colors, radius, spacing } from '../theme/tokens';
import { getAttemptLog, subscribeAttemptLog, logAttempt, type LogEntry } from '../utils/attemptLog';
import { inspectOpenBets } from '../automation/automationEngine';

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
  const [log, setLog] = useState<LogEntry[]>(getAttemptLog());

  useEffect(() => subscribeAttemptLog(() => setLog(getAttemptLog())), []);

  if (!attempt) return null;

  const interrupted = attempt.status === 'OFFLINE_ABORT_REQUESTED';
  if (attempt.status !== 'PENDING' && !interrupted) return null;

  const recent = log.slice(-5);

  // Phase 2 step 1: read-only scan of what the page says about placed bets.
  // Manual rather than automatic because it must run with the site's open-bets
  // view actually on screen, which only the user can bring up.
  const scan = () => {
    logAttempt('open-bets scan requested');
    inspectOpenBets().then((r) => logAttempt(`scan: ${r.message}`));
  };

  return (
    <View style={[styles.bar, interrupted && styles.barInterrupted]}>
      <Text style={styles.title}>
        {interrupted ? 'Bet submission interrupted' : 'Match Odds bet pending...'}
      </Text>
      {interrupted && <Text style={styles.sub}>Status will be checked when online</Text>}

      <Pressable onPress={scan} style={styles.scanBtn} hitSlop={8}>
        <Text style={styles.scanText}>Scan open bets</Text>
      </Pressable>

      {recent.length > 0 && (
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
  scanBtn: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    paddingVertical: 4,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  scanText: { color: colors.textPrimary, fontSize: 11, fontWeight: '600' },
  logBox: { maxHeight: 76, marginTop: spacing.sm },
  logLine: { color: colors.textSecondary, fontSize: 9, fontFamily: 'Courier', lineHeight: 13 },
});

export default BetAttemptBanner;
