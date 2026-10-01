import React, { useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppSelector } from '../store/hooks';
import { colors, radius, spacing, shadow } from '../theme/tokens';

type Quality = 'GOOD' | 'OK' | 'POOR' | 'VERY POOR' | 'OFFLINE';

const getQuality = (isConnected: boolean, latencyMs: number | null): Quality => {
  if (!isConnected || latencyMs === null) return 'OFFLINE';
  if (latencyMs < 150) return 'GOOD';
  if (latencyMs < 400) return 'OK';
  if (latencyMs < 800) return 'POOR';
  return 'VERY POOR';
};

const QUALITY_COLOR: Record<Quality, string> = {
  GOOD: colors.accent,
  OK: '#a8e063',
  POOR: colors.warning,
  'VERY POOR': colors.down,
  OFFLINE: colors.textMuted,
};

/**
 * In-app-only floating indicator (per product decision — a true system-wide
 * overlay would need SYSTEM_ALERT_WINDOW + a foreground service, which
 * wasn't deemed necessary). Shows Socket.IO round-trip latency as a proxy
 * for connection quality, since real device throughput isn't measurable
 * from JS without native code. Draggable; can be hidden and re-shown via
 * the small dot that remains.
 */
const FloatingNetworkWidget: React.FC = () => {
  const { isConnected, latencyMs } = useAppSelector((state) => state.signal);
  const [visible, setVisible] = useState(true);
  const pan = useRef(new Animated.ValueXY({ x: 16, y: 100 })).current;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
      onPanResponderRelease: () => {
        pan.extractOffset();
      },
    })
  ).current;

  const quality = getQuality(isConnected, latencyMs);

  if (!visible) {
    return (
      <Animated.View style={[styles.dot, { transform: pan.getTranslateTransform() }]} {...panResponder.panHandlers}>
        <TouchableOpacity onPress={() => setVisible(true)}>
          <View style={[styles.dotInner, { backgroundColor: QUALITY_COLOR[quality] }]} />
        </TouchableOpacity>
      </Animated.View>
    );
  }

  return (
    <Animated.View style={[styles.card, { transform: pan.getTranslateTransform() }]} {...panResponder.panHandlers}>
      <Text style={styles.title}>LIVE LATENCY</Text>
      <Text style={[styles.value, { color: QUALITY_COLOR[quality] }]}>
        {latencyMs !== null ? `${latencyMs} ms` : '--'}
      </Text>
      <Text style={[styles.quality, { color: QUALITY_COLOR[quality] }]}>{quality}</Text>
      <TouchableOpacity onPress={() => setVisible(false)} style={styles.stopButton}>
        <Text style={styles.stopButtonText}>STOP FLOAT</Text>
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    width: 144,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    alignItems: 'center',
    zIndex: 999,
    ...shadow.card,
  },
  title: {
    color: colors.textMuted,
    fontSize: 10,
    letterSpacing: 1.2,
    fontWeight: '700',
  },
  value: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: spacing.xs,
  },
  quality: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  stopButton: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: radius.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  stopButtonText: {
    color: colors.accent,
    fontSize: 10,
    fontWeight: '700',
  },
  dot: {
    position: 'absolute',
    zIndex: 999,
  },
  dotInner: {
    width: 22,
    height: 22,
    borderRadius: 11,
    ...shadow.card,
  },
});

export default FloatingNetworkWidget;
