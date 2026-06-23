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

/**
 * Fills (but does not submit) the amount field. Run once when the WebView
 * finishes loading, independent of any signal, so the field is already
 * populated and visibly ready before the admin ever broadcasts.
 */
export const buildFillAmountScript = (requestId: string, amountSelectors: string[], stake: number): string => `
(function () {
  var requestId = ${JSON.stringify(requestId)};
  var amountSelector = ${JSON.stringify(amountSelectors)};
  var stake = ${JSON.stringify(stake)};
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

  findElement(amountSelector)
    .then(function (amountEl) {
      setReactValue(amountEl, stake);
      amountEl.dispatchEvent(new Event('input', { bubbles: true }));
      amountEl.dispatchEvent(new Event('change', { bubbles: true }));
      report(true, 'Amount pre-filled with ' + stake);
    })
    .catch(function (err) {
      report(false, err && err.message ? err.message : 'Pre-fill failed');
    });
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
