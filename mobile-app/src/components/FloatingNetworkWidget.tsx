import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, PanResponder, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
/** Height of the widget's largest form, used to keep it fully on screen. */
const CARD_H = 132;
const CARD_W = 144;
/** Clear of the tab bar so it never sits on top of the tab icons. */
const TAB_BAR_CLEARANCE = 76;

const FloatingNetworkWidget: React.FC = () => {
  const { isConnected, latencyMs } = useAppSelector((state) => state.signal);
  const [visible, setVisible] = useState(true);
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = Dimensions.get('window');

  /**
   * Starts low on the right rather than near the top-left.
   *
   * At its old default of y=100 it sat directly over the header area of
   * whatever page the WebView had loaded, which reads as the two screens
   * being merged: a betting site's own logo and balance bar are exactly
   * there, and the widget has zIndex 999 so it covered them.
   */
  const startX = Math.max(8, screenW - CARD_W - 12);
  const startY = Math.max(
    insets.top + 8,
    screenH - insets.bottom - TAB_BAR_CLEARANCE - CARD_H - 12,
  );
  const pan = useRef(new Animated.ValueXY({ x: startX, y: startY })).current;

  // Track the position without reading Animated's private __getValue(), which
  // is undocumented and has changed shape across React Native releases.
  const posRef = useRef({ x: startX, y: startY });
  useEffect(() => {
    const id = pan.addListener((v) => { posRef.current = v; });
    return () => pan.removeListener(id);
  }, [pan]);

  /**
   * Keep it on screen and out of the header and tab bar.
   *
   * Without this a drag could park it under the navigation header, where it
   * is both invisible and untouchable — the user cannot get it back, and it
   * still covers whatever is beneath.
   */
  const clamp = () => {
    const minY = insets.top + 8;
    const maxY = Math.max(minY, screenH - insets.bottom - TAB_BAR_CLEARANCE - CARD_H);
    const minX = 8;
    const maxX = Math.max(minX, screenW - CARD_W - 8);
    const { x, y } = posRef.current;
    const cx = Math.min(Math.max(x, minX), maxX);
    const cy = Math.min(Math.max(y, minY), maxY);
    if (cx !== x || cy !== y) {
      pan.flattenOffset();
      Animated.spring(pan, { toValue: { x: cx, y: cy }, useNativeDriver: false, friction: 7 }).start();
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
      onPanResponderRelease: () => {
        pan.extractOffset();
        clamp();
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
