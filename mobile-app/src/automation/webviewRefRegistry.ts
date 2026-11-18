import type React from 'react';
import { findNodeHandle, UIManager } from 'react-native';
import { WebView } from 'react-native-webview';

/**
 * The imperative handle a mounted WebView exposes.
 *
 * react-native-webview 14 made WebView a function component with
 * useImperativeHandle, so `WebView` is a value, not an instance type, and
 * cannot be used to type a ref any more. Derive it from the component so this
 * keeps tracking whatever the library exposes.
 */
export type WebViewHandle = React.ComponentRef<typeof WebView>;

// Module-level singleton holding the currently mounted WebView ref — mirrors
// the backend's io-instance pattern. A ref can't live in Redux (not
// serializable), so this is the one place automationEngine reaches into to
// call injectJavaScript on whichever WebView is actually on screen.
let webviewRef: WebViewHandle | null = null;

/**
 * Monotonic identity for the mounted WebView.
 *
 * An armed attempt records this, and the guard refuses to submit if it has
 * moved: a reloaded page is not the page the bet was validated against, and
 * the slip that was checked may no longer exist.
 */
let webViewToken = 0;
export const getWebViewToken = (): number => webViewToken;

export const setWebViewRef = (ref: WebViewHandle | null): void => {
  if (ref !== webviewRef) webViewToken += 1;
  webviewRef = ref;
};

/**
 * Record that the page navigated or reloaded.
 *
 * Called on every load, because the ref object survives a page reload
 * unchanged: relying on ref identity alone would leave an attempt armed
 * against a slip that no longer exists on the newly loaded page.
 */
export const markWebViewLoaded = (): void => {
  webViewToken += 1;
};

export const getWebViewRef = (): WebViewHandle | null => webviewRef;

/**
 * Returns the WebView's absolute position on the physical screen (in logical
 * px / dp). Used by the native tap flow to convert WebView-relative CSS
 * coordinates into absolute screen coordinates.
 */
export const measureWebView = (): Promise<{ pageX: number; pageY: number }> =>
  new Promise((resolve, reject) => {
    if (!webviewRef) {
      reject(new Error('No WebView ref'));
      return;
    }
    const handle = findNodeHandle(webviewRef as any);
    if (!handle) {
      reject(new Error('Could not get native handle for WebView'));
      return;
    }
    UIManager.measure(handle, (_fx, _fy, _w, _h, pageX, pageY) => {
      resolve({ pageX, pageY });
    });
  });
