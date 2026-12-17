import type React from 'react';
import { findNodeHandle, UIManager } from 'react-native';
import { WebView } from 'react-native-webview';

/**
 * The imperative handle a mounted WebView exposes.
 *
 * react-native-webview 14 made WebView a function component with
 * useImperativeHandle, so `WebView` is a value rather than an instance type
 * and can no longer type a ref. Deriving it from the component keeps this
 * tracking whatever the library actually exposes.
 */
export type WebViewHandle = React.ComponentRef<typeof WebView>;

// Module-level singleton holding the currently mounted WebView ref — mirrors
// the backend's io-instance pattern. A ref can't live in Redux (not
// serializable), so this is the one place automationEngine reaches into to
// call injectJavaScript on whichever WebView is actually on screen.
let webviewRef: WebViewHandle | null = null;

export const setWebViewRef = (ref: WebViewHandle | null): void => {
  webviewRef = ref;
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
