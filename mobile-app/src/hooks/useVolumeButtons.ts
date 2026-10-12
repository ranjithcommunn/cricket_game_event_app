import { useEffect } from 'react';
import { DeviceEventEmitter, Platform } from 'react-native';
import { Direction } from '../types';

/**
 * Listens for the native "VolumeButtonPressed" event emitted by the
 * Android-only MainActivity.dispatchKeyEvent override (see
 * plugins/withVolumeButtons.js). No-ops on iOS — Apple's public APIs don't
 * allow intercepting hardware volume keys outside the camera-capture use
 * case, so iOS stays on-screen-button-only (see TECHNICAL_DESIGN.md).
 * Requires a custom dev client build — this event never fires in plain
 * Expo Go since the native override isn't compiled in there.
 */
export const useVolumeButtons = (onPress: (direction: Direction) => void): void => {
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;

    const subscription = DeviceEventEmitter.addListener('VolumeButtonPressed', (direction: Direction) => {
      onPress(direction);
    });

    return () => subscription.remove();
  }, [onPress]);
};
