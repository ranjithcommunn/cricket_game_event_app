import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useAppSelector } from '../store/hooks';
import { colors, radius, spacing } from '../theme/tokens';

/**
 * Phase 1 status strip for an in-flight bet attempt.
 *
 * Deliberately never says "cancelled". Going offline stops OUR automation; it
 * does not retract anything the exchange may already have accepted, and the
 * wording must not imply otherwise.
 */
const BetAttemptBanner: React.FC = () => {
  const attempt = useAppSelector((s) => s.betAttempt.current);
  if (!attempt) return null;

  if (attempt.status === 'PENDING') {
    return (
      <View style={[styles.bar, { backgroundColor: colors.surfaceRaised }]}>
        <Text style={styles.title}>Match Odds bet pending...</Text>
      </View>
    );
  }

  if (attempt.status === 'OFFLINE_ABORT_REQUESTED') {
    return (
      <View style={[styles.bar, { backgroundColor: colors.surfaceRaised }]}>
        <Text style={styles.title}>Bet submission interrupted</Text>
        <Text style={styles.sub}>Status will be checked when online</Text>
      </View>
    );
  }

  return null;
};

const styles = StyleSheet.create({
  bar: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
    margin: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { color: colors.textPrimary, fontWeight: '700', fontSize: 13 },
  sub: { color: colors.textSecondary, fontSize: 11, marginTop: 2 },
});

export default BetAttemptBanner;
