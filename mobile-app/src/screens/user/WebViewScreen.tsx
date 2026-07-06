import React, { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HomeStackParamList } from '../../navigation/types';
import { useAppDispatch } from '../../store/hooks';
import { setActiveWebView } from '../../store/activeWebViewSlice';
import { setWebViewRef } from '../../automation/webviewRefRegistry';
import { handleWebViewMessage, fillAmount } from '../../automation/automationEngine';
import { useSettingsQuery } from '../../api/settingsApi';
import { SELECTOR_PROFILE_REGISTRY } from '../../config/selectorProfiles';

// Android's embedded WebView has no Service Worker support at all —
// navigator.serviceWorker is simply undefined. Sites built as installable
// PWAs (often paired with Firebase push messaging) call
// navigator.serviceWorker.addEventListener(...) unguarded during their
// bootstrap script, which throws and aborts the rest of that script before
// their Angular/React app ever mounts — confirmed root cause of a blank
// screen on allpanelexch9.co. Stub it out as a harmless no-op object before
// any page script runs so that call no longer throws.
const SERVICE_WORKER_POLYFILL = `
(function () {
  if (!navigator.serviceWorker) {
    try {
      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          addEventListener: function () {},
          removeEventListener: function () {},
          register: function () { return Promise.reject(new Error('serviceWorker not supported in WebView')); },
          ready: new Promise(function () {}),
          controller: null,
        },
        configurable: true,
      });
    } catch (e) {}
  }
})();
`;

// Wraps every click-event listener the page registers so that
// event.isTrusted reads as true even for synthetic .click() calls.
// Sites like allpanelexch9.co / nitinn247.com check isTrusted in their
// Place Bet handler and silently bail if it's false. Patching addEventListener
// before page scripts run means every handler they attach gets our wrapper,
// so our automation's .click() passes the check without needing a native
// MotionEvent. Object.defineProperty on the event *instance* shadows the
// non-configurable prototype getter safely in Chromium / Android WebView.
const TRUSTED_CLICK_PATCH = `
(function () {
  var _ael = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if (type === 'click' && typeof fn === 'function') {
      var wrapped = function (e) {
        try {
          Object.defineProperty(e, 'isTrusted', {
            configurable: true,
            get: function () { return true; }
          });
        } catch (_) {}
        return fn.apply(this, arguments);
      };
      return _ael.call(this, type, wrapped, opts);
    }
    return _ael.call(this, type, fn, opts);
  };
})();
`;

// Forwards the page's own JS errors back to the RN side (visible in the
// Metro/Expo terminal) — without this, a site that fails to render (blank
// screen) gives no way to tell whether it's a JS crash, a network/SSL
// failure, or something else, since the WebView's console isn't otherwise
// reachable without USB remote debugging.
const DEBUG_FORWARD_SCRIPT = `
${SERVICE_WORKER_POLYFILL}
${TRUSTED_CLICK_PATCH}
(function () {
  function post(kind, message) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        source: 'cricket-page-debug',
        kind: kind,
        message: String(message)
      }));
    }
  }
  window.addEventListener('error', function (e) {
    post('error', (e.message || 'Unknown error') + ' @ ' + (e.filename || '') + ':' + (e.lineno || ''));
  });
  window.addEventListener('unhandledrejection', function (e) {
    post('unhandledrejection', e.reason && e.reason.message ? e.reason.message : e.reason);
  });
  post('loaded', document.location.href);
})();
true;
`;

type Props = NativeStackScreenProps<HomeStackParamList, 'WebViewScreen'>;

const WebViewScreen: React.FC<Props> = ({ route, navigation }) => {
  const { type, url } = route.params;
  const dispatch = useAppDispatch();
  const webviewRef = useRef<WebView>(null);
  const { data: settings } = useSettingsQuery();

  useEffect(() => {
    navigation.setOptions({ title: url });
  }, [navigation, url]);

  // Mark this Type/URL as the active WebView — and register its ref for the
  // automation engine — only once it has finished loading. The auto-trigger
  // must never fire against a page that hasn't rendered the target elements
  // yet (per PRD §2.5: foreground + loaded only).
  const handleLoadEnd = () => {
    setWebViewRef(webviewRef.current);
    dispatch(setActiveWebView({ type, url }));

    // Pre-fill the amount as soon as the page is ready — don't wait for a
    // signal. Only the button click should be gated on a matching signal.
    const selectorKey = settings?.selectorKeys?.[type];
    const profile = selectorKey ? SELECTOR_PROFILE_REGISTRY[selectorKey] : undefined;
    if (settings && profile) {
      fillAmount(profile, settings.defaultStake).then((result) => {
        if (result.success) {
          console.log('Fill watcher started:', result.message);
        } else {
          console.warn('Fill watcher failed to start:', result.message);
        }
      });
    }
  };

  useEffect(() => {
    return () => {
      setWebViewRef(null);
      dispatch(setActiveWebView(null));
    };
  }, [dispatch]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const parsed = JSON.parse(event.nativeEvent.data);
      if (parsed.source === 'cricket-page-debug') {
        console.warn(`[WebView ${parsed.kind}] ${url}:`, parsed.message);
        return;
      }
    } catch {
      // Not JSON / not our debug message — fall through to automation handling.
    }
    handleWebViewMessage(event);
  };

  const handleError: NonNullable<React.ComponentProps<typeof WebView>['onError']> = (event) => {
    console.error('WebView navigation error:', url, event.nativeEvent);
  };

  const handleHttpError: NonNullable<React.ComponentProps<typeof WebView>['onHttpError']> = (event) => {
    console.error('WebView HTTP error:', url, event.nativeEvent.statusCode, event.nativeEvent.description);
  };

  return (
    <WebView
      ref={webviewRef}
      source={{ uri: url }}
      style={styles.webview}
      onLoadEnd={handleLoadEnd}
      onMessage={handleMessage}
      onError={handleError}
      onHttpError={handleHttpError}
      injectedJavaScriptBeforeContentLoaded={DEBUG_FORWARD_SCRIPT}
      // Several betting sites are Angular/React SPAs that read/write
      // localStorage on startup and silently render a blank page if it
      // throws — RN WebView disables DOM storage by default on Android.
      // The default embedded-WebView user agent also gets blocked outright
      // by some sites' anti-bot checks (blank page, no console error
      // either way), so present as a real mobile Chrome browser instead.
      domStorageEnabled
      javaScriptEnabled
      thirdPartyCookiesEnabled
      mixedContentMode="always"
      userAgent="Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
    />
  );
};

const styles = StyleSheet.create({
  webview: { flex: 1 },
});

export default WebViewScreen;
