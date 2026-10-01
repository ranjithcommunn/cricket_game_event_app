import React, { useCallback, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Platform, Pressable } from 'react-native';
import { Text, IconButton } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppSelector } from '../../store/hooks';
import { useSocket } from '../../hooks/useSocket';
import { useVolumeButtons } from '../../hooks/useVolumeButtons';
import LogoutButton from '../../components/LogoutButton';
import { Direction } from '../../types';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

const AdminDashboardScreen: React.FC = () => {
  const user = useAppSelector((state) => state.auth.user);
  const isConnected = useAppSelector((state) => state.signal.isConnected);
  const { emitSignal, lastAck } = useSocket(true);
  const insets = useSafeAreaInsets();
  const [isHidden, setIsHidden] = useState(false);

  const handleVolumeButton = useCallback((direction: Direction) => emitSignal(direction), [emitSignal]);
  useVolumeButtons(handleVolumeButton);

  // Volume buttons keep working while hidden — useVolumeButtons above is a
  // plain effect, not tied to what's rendered below.
  if (isHidden) {
    return <Pressable style={styles.hiddenScreen} onPress={() => setIsHidden(false)} />;
  }

  return (
    <LinearGradient colors={gradients.background} style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Admin Panel</Text>
          <Text style={styles.subtitle}>{user?.name}</Text>
        </View>
        <View style={styles.headerActions}>
          <IconButton icon="eye-off-outline" iconColor={colors.textPrimary} onPress={() => setIsHidden(true)} />
          <LogoutButton />
        </View>
      </View>

      <View style={styles.statusPill}>
        <View style={[styles.statusDot, { backgroundColor: isConnected ? colors.up : colors.down }]} />
        <Text style={styles.statusText}>{isConnected ? 'Connected' : 'Disconnected'}</Text>
      </View>

      <View style={styles.ackPill}>
        {lastAck ? (
          <>
            <Text
              style={[
                styles.ackText,
                { color: lastAck.direction === 'up' ? colors.up : colors.down },
              ]}
            >
              {lastAck.direction.toUpperCase()}
            </Text>
            <Text style={styles.ackStatus}>
              {lastAck.status === 'pending' && 'Sending...'}
              {lastAck.status === 'acked' && '✓ Broadcast sent'}
              {lastAck.status === 'error' && `✗ ${lastAck.message ?? 'Failed'}`}
              {lastAck.status !== 'pending' &&
                ` at ${new Date(lastAck.timestamp).toLocaleTimeString()}`}
            </Text>
          </>
        ) : (
          <Text style={styles.ackStatus}>No signal sent yet</Text>
        )}
      </View>

      <View style={styles.centerArea}>
        <View style={styles.buttonRow}>
          <TouchableOpacity activeOpacity={0.85} style={styles.signalButtonWrapper} onPress={() => emitSignal('down')}>
            <LinearGradient colors={gradients.down} style={styles.signalButton}>
              {lastAck?.direction === 'down' && lastAck.status === 'pending' && (
                <View style={styles.pressedRing} />
              )}
              <Text style={styles.signalLabel}>DOWN</Text>
              <Text style={styles.signalValue}>0</Text>
            </LinearGradient>
          </TouchableOpacity>

          <TouchableOpacity activeOpacity={0.85} style={styles.signalButtonWrapper} onPress={() => emitSignal('up')}>
            <LinearGradient colors={gradients.up} style={styles.signalButton}>
              {lastAck?.direction === 'up' && lastAck.status === 'pending' && (
                <View style={styles.pressedRing} />
              )}
              <Text style={styles.signalLabel}>UP</Text>
              <Text style={styles.signalValue}>1</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>

        {Platform.OS === 'android' && (
          <Text style={styles.hint}>Physical volume buttons also trigger Up/Down</Text>
        )}
      </View>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: spacing.xl,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  hiddenScreen: {
    flex: 1,
    backgroundColor: '#000000',
  },
  title: { ...typography.title },
  subtitle: { ...typography.body, marginTop: 2 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.lg,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: spacing.sm,
  },
  statusText: { ...typography.body, color: colors.textPrimary, fontSize: 13 },
  ackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  ackText: { fontSize: 13, fontWeight: '800' },
  ackStatus: { ...typography.body, color: colors.textSecondary, fontSize: 13 },
  pressedRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.6)',
    borderRadius: radius.lg,
  },
  centerArea: {
    flex: 1,
    justifyContent: 'center',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.lg,
  },
  signalButtonWrapper: {
    flex: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
    ...shadow.card,
  },
  signalButton: {
    height: 150,
    justifyContent: 'center',
    alignItems: 'center',
  },
  signalLabel: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: spacing.sm,
  },
  signalValue: {
    color: colors.textPrimary,
    fontSize: 44,
    fontWeight: '800',
  },
  hint: {
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xl,
    fontSize: 12,
  },
});

export default AdminDashboardScreen;
