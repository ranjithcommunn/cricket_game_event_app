import React, { useEffect, useState } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { Text } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HomeStackParamList } from '../../navigation/types';
import { TYPE_TILES } from '../../config/types';
import { useAppSelector } from '../../store/hooks';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

type Props = NativeStackScreenProps<HomeStackParamList, 'Home'>;

const STALE_AFTER_MS = 60_000;

const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const { isConnected, lastSignal } = useAppSelector((state) => state.signal);
  const user = useAppSelector((state) => state.auth.user);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(interval);
  }, []);

  const isStale = !lastSignal || now - new Date(lastSignal.timestamp).getTime() > STALE_AFTER_MS;

  return (
    <LinearGradient colors={gradients.background} style={styles.container}>
      {user && <Text style={styles.greeting}>Hi, {user.name}</Text>}
      <View style={styles.liveSignalCard}>
        <Text style={styles.liveSignalLabel}>LIVE SIGNAL</Text>
        {lastSignal && !isStale ? (
          <Text style={styles.liveSignalValue}>
            {lastSignal.signal.toUpperCase()} at {new Date(lastSignal.timestamp).toLocaleTimeString()}
          </Text>
        ) : (
          <Text style={styles.liveSignalWaiting}>Waiting for message...</Text>
        )}
        <View style={styles.connectionRow}>
          <View style={[styles.statusDot, { backgroundColor: isConnected ? colors.up : colors.down }]} />
          <Text style={styles.connectionText}>{isConnected ? 'Connected' : 'Disconnected'}</Text>
        </View>
      </View>

      <Text style={styles.heading}>Select a Type</Text>
      <FlatList
          // iOS native-stack and tab headers are translucent; without this the
          // first row renders underneath them and cannot be scrolled clear.
          contentInsetAdjustmentBehavior="automatic"
        data={TYPE_TILES.filter((t) => t.visible)}
        keyExtractor={(item) => item.key}
        numColumns={3}
        contentContainerStyle={styles.grid}
        renderItem={({ item }) => (
          <TouchableOpacity
            activeOpacity={0.8}
            style={styles.tileWrapper}
            onPress={() => navigation.navigate('TypeUrlList', { type: item.key, label: item.label })}
          >
            <View style={[styles.tile, { backgroundColor: item.color }]}>
              <LinearGradient
                colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.28)']}
                style={styles.tileOverlay}
              />
              <Text style={styles.tileLabel}>{item.label}</Text>
            </View>
          </TouchableOpacity>
        )}
      />
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: spacing.lg,
  },
  greeting: {
    ...typography.body,
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  liveSignalCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  liveSignalLabel: { ...typography.caption, marginBottom: spacing.sm },
  liveSignalValue: { ...typography.display, fontSize: 22 },
  liveSignalWaiting: { ...typography.display, fontSize: 20 },
  connectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: spacing.sm,
  },
  connectionText: { ...typography.body, fontSize: 13 },
  heading: {
    ...typography.title,
    fontSize: 17,
    marginVertical: spacing.md,
    marginLeft: spacing.xs,
  },
  grid: {
    gap: spacing.md,
  },
  tileWrapper: {
    flex: 1,
    margin: spacing.xs,
    borderRadius: radius.md,
    ...shadow.card,
  },
  tile: {
    aspectRatio: 1,
    borderRadius: radius.md,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.sm,
    overflow: 'hidden',
  },
  tileOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  tileLabel: {
    color: colors.textPrimary,
    fontWeight: '700',
    textAlign: 'center',
  },
});

export default HomeScreen;
