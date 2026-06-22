import { WebView } from 'react-native-webview';

// Module-level singleton holding the currently mounted WebView ref — mirrors
// the backend's io-instance pattern. A ref can't live in Redux (not
// serializable), so this is the one place automationEngine reaches into to
// call injectJavaScript on whichever WebView is actually on screen.
let webviewRef: WebView | null = null;

export const setWebViewRef = (ref: WebView | null): void => {
  webviewRef = ref;
};

export const getWebViewRef = (): WebView | null => webviewRef;
