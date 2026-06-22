import { SelectorProfile } from '../config/selectorProfiles';
import { Direction } from '../types';

const MAX_RETRIES = 10;
const RETRY_INTERVAL_MS = 300;

/**
 * Builds a self-contained injected script. Runs entirely inside the
 * WebView's JS context — has no access to React Native APIs other than
 * `window.ReactNativeWebView.postMessage`, which is how it reports success/
 * failure back to the app (consumed by automationEngine's onMessage
 * handler). Polls for the target elements since SPA sites often keep
 * rendering after the WebView's onLoadEnd fires.
 */
export const buildInjectionScript = (
  requestId: string,
  profile: SelectorProfile,
  stake: number,
  direction: Direction
): string => {
  const buttonSelector = direction === 'up' ? profile.upButtonSelector : profile.downButtonSelector;

  return `
(function () {
  var requestId = ${JSON.stringify(requestId)};
  var amountSelector = ${JSON.stringify(profile.amountSelector)};
  var buttonSelector = ${JSON.stringify(buttonSelector)};
  var stake = ${JSON.stringify(stake)};
  var maxRetries = ${MAX_RETRIES};
  var retryIntervalMs = ${RETRY_INTERVAL_MS};

  function report(success, message) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        source: 'cricket-signal-automation',
        requestId: requestId,
        success: success,
        message: message
      }));
    }
  }

  function findElement(selector) {
    return new Promise(function (resolve, reject) {
      var attempts = 0;
      var timer = setInterval(function () {
        var el = document.querySelector(selector);
        attempts += 1;
        if (el) {
          clearInterval(timer);
          resolve(el);
        } else if (attempts >= maxRetries) {
          clearInterval(timer);
          reject(new Error('Element not found: ' + selector));
        }
      }, retryIntervalMs);
    });
  }

  findElement(amountSelector)
    .then(function (amountEl) {
      amountEl.value = stake;
      amountEl.dispatchEvent(new Event('input', { bubbles: true }));
      amountEl.dispatchEvent(new Event('change', { bubbles: true }));
      return findElement(buttonSelector);
    })
    .then(function (buttonEl) {
      buttonEl.click();
      report(true, 'Triggered with stake ' + stake);
    })
    .catch(function (err) {
      report(false, err && err.message ? err.message : 'Automation failed');
    });
})();
true;
`;
};
