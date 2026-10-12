import { NativeModules } from 'react-native';

/**
 * Dispatches a real Android MotionEvent (ACTION_DOWN + ACTION_UP) to the
 * window's root view at the given absolute screen coordinates (physical
 * pixels). This produces a trusted touch event in the WebView — isTrusted
 * will be true in JS, bypassing anti-bot click guards that reject synthetic
 * .click() calls.
 */
export const tapAt = (screenX: number, screenY: number): void => {
  NativeModules.NativeTap?.tapAt(screenX, screenY);
};
