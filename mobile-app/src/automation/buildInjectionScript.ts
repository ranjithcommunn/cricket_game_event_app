const MAX_RETRIES = 10;
const RETRY_INTERVAL_MS = 300;

const POLL_HELPERS = `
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

  function queryFirstMatch(selectors) {
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (el) return el;
    }
    return null;
  }

  function findElement(selectors) {
    return new Promise(function (resolve, reject) {
      // Check immediately — on a matching signal the button is almost
      // always already on screen (filled in earlier, independent of any
      // signal), so waiting for the first setInterval tick before even
      // looking would add a flat, unnecessary retryIntervalMs of delay.
      var immediate = queryFirstMatch(selectors);
      if (immediate) {
        resolve(immediate);
        return;
      }

      var attempts = 0;
      var timer = setInterval(function () {
        var el = queryFirstMatch(selectors);
        attempts += 1;
        if (el) {
          clearInterval(timer);
          resolve(el);
        } else if (attempts >= maxRetries) {
          clearInterval(timer);
          reject(new Error('Element not found: ' + selectors.join(', ')));
        }
      }, retryIntervalMs);
    });
  }
`;

const WATCHER_INTERVAL_MS = 1000;

/**
 * Starts (or updates) a persistent background watcher for the amount field —
 * injected once on WebView load, but keeps running for the life of the page,
 * not just a bounded few seconds. Some sites (exchange-style betting UIs)
 * only render the amount field after the User manually opens a bet slip,
 * which can happen well after onLoadEnd — a bounded one-shot poll would give
 * up long before that ever happens.
 *
 * Only fills when the field is at its untouched default (empty or "0"), so
 * it doesn't fight a stake the User deliberately typed in themselves; a
 * freshly-opened bet slip on these sites resets to "0", which is what
 * triggers the next auto-fill.
 */
export const buildFillAmountScript = (requestId: string, amountSelectors: string[], stake: number): string => `
(function () {
  var requestId = ${JSON.stringify(requestId)};
  var amountSelectors = ${JSON.stringify(amountSelectors)};
  window.__cricketTargetStake = ${JSON.stringify(stake)};
  ${POLL_HELPERS}

  function setReactValue(el, value) {
    // Plain "el.value = x" goes through React's patched instance setter,
    // which also updates its internal _valueTracker — so the input event
    // dispatched right after looks like a no-op to React and its state
    // never updates, even though the DOM visibly shows the new value.
    // Calling the native prototype setter bypasses that patch.
    var proto = Object.getPrototypeOf(el);
    var descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
  }

  if (window.__cricketFillWatcherActive) {
    report(true, 'Background amount watcher already running, target stake updated');
    return;
  }
  window.__cricketFillWatcherActive = true;

  setInterval(function () {
    var el = queryFirstMatch(amountSelectors);
    if (!el) return;

    var current = el.value;
    var isUntouched = current === '' || current === null || Number(current) === 0;
    if (!isUntouched) return;

    var target = window.__cricketTargetStake;
    if (String(current) === String(target)) return;

    setReactValue(el, target);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, ${WATCHER_INTERVAL_MS});

  report(true, 'Background amount watcher started');
})();
true;
`;

/**
 * Clicks the direction's button only. Run on a matching signal — the
 * amount is assumed to already be filled by buildFillAmountScript.
 */
export const buildClickButtonScript = (requestId: string, buttonSelectors: string[]): string => `
(function () {
  var requestId = ${JSON.stringify(requestId)};
  var buttonSelector = ${JSON.stringify(buttonSelectors)};
  ${POLL_HELPERS}

  findElement(buttonSelector)
    .then(function (buttonEl) {
      buttonEl.click();
      report(true, 'Button clicked');
    })
    .catch(function (err) {
      report(false, err && err.message ? err.message : 'Automation failed');
    });
})();
true;
`;
