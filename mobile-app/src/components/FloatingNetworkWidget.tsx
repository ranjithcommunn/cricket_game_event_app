import React, { useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useAppSelector } from '../store/hooks';

type Quality = 'GOOD' | 'OK' | 'POOR' | 'VERY POOR' | 'OFFLINE';

const getQuality = (isConnected: boolean, latencyMs: number | null): Quality => {
  if (!isConnected || latencyMs === null) return 'OFFLINE';
  if (latencyMs < 150) return 'GOOD';
  if (latencyMs < 400) return 'OK';
  if (latencyMs < 800) return 'POOR';
  return 'VERY POOR';
};

const QUALITY_COLOR: Record<Quality, string> = {
  GOOD: '#4cd6c0',
  OK: '#a8e063',
  POOR: '#f3a712',
  'VERY POOR': '#e63946',
  OFFLINE: '#666',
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
    width: 140,
    backgroundColor: 'rgba(26,26,46,0.95)',
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
    elevation: 6,
    zIndex: 999,
  },
  title: {
    color: '#888',
    fontSize: 10,
    letterSpacing: 1,
  },
  value: {
    fontSize: 22,
    fontWeight: 'bold',
    marginTop: 4,
  },
  quality: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
    marginBottom: 8,
  },
  stopButton: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  stopButtonText: {
    color: '#4cd6c0',
    fontSize: 10,
    fontWeight: '600',
  },
  dot: {
    position: 'absolute',
    zIndex: 999,
  },
  dotInner: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
});

export default FloatingNetworkWidget;
