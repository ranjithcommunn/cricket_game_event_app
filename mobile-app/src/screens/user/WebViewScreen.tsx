import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import BetAttemptBanner from '../../components/BetAttemptBanner';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HomeStackParamList } from '../../navigation/types';
import { useAppDispatch } from '../../store/hooks';
import { setActiveWebView } from '../../store/activeWebViewSlice';
import { setWebViewRef, markWebViewLoaded, type WebViewHandle } from '../../automation/webviewRefRegistry';
import { installSideCapture } from '../../automation/automationEngine';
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
//
// Only injected for the specific hostnames below (see NEEDS_TRUSTED_CLICK_PATCH)
// — NOT applied globally. Overwriting EventTarget.prototype.addEventListener
// is a classic bot-detection tripwire (anti-bot scripts routinely check
// whether core prototypes have been tampered with), and cric365online.com's
// Cloudflare Turnstile login check was suspected to be failing because of
// exactly this, applied to every site regardless of whether it needed it.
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

// Some skin sites (confirmed: mgm91.net) don't render their own bet slip
// at all — they embed the ENTIRE sportsbook UI (odds, stake input, Place
// Bet) inside a full-size cross-origin <iframe> from a third-party
// white-label provider (confirmed: betsstudio.powerplay247.com, loaded via
// an iframe named "auth" that actually fills the whole page, not a small
// hidden SSO frame). A script injected into the top document can never
// read or write into a cross-origin iframe's DOM — that's a hard browser
// security boundary (Same-Origin Policy), not a selector problem, so no
// amountSelectors/upButtonSelectors entry could ever have matched there.
// Fix: once that iframe shows up, navigate the WHOLE WebView to the
// iframe's own src so the betting UI becomes the top-level document,
// where the normal fill/click logic can reach it directly. Confirmed
// working: navigating straight to the captured iframe src (session token
// and all) loads the same live, logged-in sportsbook standalone.
const WHITELABEL_IFRAME_UNWRAP = `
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

  if (location.hostname.indexOf('powerplay247.com') !== -1) return;

  function tryUnwrap() {
    var f = document.querySelector('iframe[src*="powerplay247.com"]');
    if (f && f.src) {
      post('iframe-unwrap', 'Redirecting top frame to ' + f.src);
      window.location.href = f.src;
      return true;
    }
    return false;
  }

  function start() {
    if (tryUnwrap()) return;
    var observer = new MutationObserver(function () {
      if (tryUnwrap()) observer.disconnect();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // Stop watching after 20s — if the iframe never shows up, this isn't a
    // white-label skin site and there's nothing to unwrap.
    setTimeout(function () { observer.disconnect(); }, 20000);
  }

  // documentElement is created by the parser before scripts injected at
  // document-start can run in every WebView implementation we've seen, but
  // guard with a short retry anyway rather than assume it.
  if (document.documentElement) {
    start();
  } else {
    var wait = setInterval(function () {
      if (document.documentElement) {
        clearInterval(wait);
        start();
      }
    }, 10);
  }
})();
`;

// Forwards the page's own JS errors back to the RN side (visible in the
// Metro/Expo terminal) — without this, a site that fails to render (blank
// screen) gives no way to tell whether it's a JS crash, a network/SSL
// failure, or something else, since the WebView's console isn't otherwise
// reachable without USB remote debugging.
const COMMON_DEBUG_SCRIPT = `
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

// Hostnames confirmed to need TRUSTED_CLICK_PATCH's isTrusted spoof — kept
// as an opt-in allowlist rather than injecting it everywhere (see comment
// on TRUSTED_CLICK_PATCH above for why).
const NEEDS_TRUSTED_CLICK_PATCH = ['allpanelexch9.co', 'nitinn247.com'];

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function buildDebugForwardScript(url: string): string {
  const hostname = hostnameOf(url);
  const needsTrustedClickPatch = NEEDS_TRUSTED_CLICK_PATCH.some(
    (h) => hostname === h || hostname.endsWith(`.${h}`)
  );
  return `
${SERVICE_WORKER_POLYFILL}
${needsTrustedClickPatch ? TRUSTED_CLICK_PATCH : ''}
${WHITELABEL_IFRAME_UNWRAP}
${COMMON_DEBUG_SCRIPT}
`;
}

type Props = NativeStackScreenProps<HomeStackParamList, 'WebViewScreen'>;

const WebViewScreen: React.FC<Props> = ({ route, navigation }) => {
  const { type, url } = route.params;
  const dispatch = useAppDispatch();
  const webviewRef = useRef<WebViewHandle>(null);
  const hasLoadedRef = useRef(false);
  const { data: settings } = useSettingsQuery();
  const debugForwardScript = useMemo(() => buildDebugForwardScript(url), [url]);

  useEffect(() => {
    navigation.setOptions({ title: url });
  }, [navigation, url]);

  // Mark this Type/URL as the active WebView — and register its ref for the
  // automation engine — only once it has finished loading. The auto-trigger
  // must never fire against a page that hasn't rendered the target elements
  // yet (per PRD §2.5: foreground + loaded only).
  const handleLoadEnd = () => {
    setWebViewRef(webviewRef.current);
    // The ref object is unchanged across a page reload, so the load itself is
    // what invalidates an armed attempt.
    markWebViewLoaded();
    // Re-installed per load; the previous page's recorded tap goes with it.
    installSideCapture();
    dispatch(setActiveWebView({ type, url }));
    hasLoadedRef.current = true;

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

  // This screen stays mounted in the background when the user switches to
  // the Settings tab (native-stack screens under a tab navigator aren't
  // unmounted on blur) — so saving a new default stake there previously had
  // no effect on an already-open WebView until it was fully unmounted and
  // reloaded (navigating away from this screen entirely and back in).
  // Re-push the stake into the already-running watcher live instead.
  useEffect(() => {
    if (!hasLoadedRef.current || !settings) return;
    const selectorKey = settings.selectorKeys?.[type];
    const profile = selectorKey ? SELECTOR_PROFILE_REGISTRY[selectorKey] : undefined;
    if (!profile) return;
    fillAmount(profile, settings.defaultStake).then((result) => {
      if (result.success) {
        console.log('Stake updated live:', result.message);
      } else {
        console.warn('Live stake update failed:', result.message);
      }
    });
  }, [settings?.defaultStake]);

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
    <View style={styles.container}>
      <WebView
      ref={webviewRef}
      source={{ uri: url }}
      style={styles.webview}
      onLoadEnd={handleLoadEnd}
      onMessage={handleMessage}
      onError={handleError}
      onHttpError={handleHttpError}
      injectedJavaScriptBeforeContentLoaded={debugForwardScript}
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
      // iOS 16.4+ WKWebView content is invisible to Safari's Web Inspector
      // unless the app opts in explicitly (isInspectable) — the phone-side
      // "Web Inspector" toggle in Settings > Safari > Advanced alone isn't
      // enough. Gated to dev builds only; no debugging surface in release.
      webviewDebuggingEnabled={__DEV__}
      userAgent="Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
      />
      {/* After the WebView so it paints above it; it is an absolute overlay. */}
      <BetAttemptBanner />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  webview: { flex: 1 },
});

export default WebViewScreen;
