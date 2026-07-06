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

  function isVisible(el) {
    var rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    var style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return true;
  }

  function queryFirstMatch(selectors) {
    // Some sites render duplicate desktop/mobile copies of the same bet
    // slip simultaneously (one hidden via CSS depending on viewport) —
    // both match the same selector. document.querySelector alone would
    // grab whichever comes first in the DOM regardless of which one is
    // actually on screen, so prefer a genuinely visible match across all
    // selectors before falling back to "first match found" if nothing
    // visible exists yet (e.g. still animating in).
    var fallback = null;
    for (var i = 0; i < selectors.length; i++) {
      var matches = document.querySelectorAll(selectors[i]);
      for (var j = 0; j < matches.length; j++) {
        if (isVisible(matches[j])) return matches[j];
        if (!fallback) fallback = matches[j];
      }
    }
    return fallback;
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
 * Tags each element it fills with the value it set, so it doesn't fight a
 * stake the User deliberately typed in themselves afterward — only refills
 * when the field's current value still matches its own last-set tag (or has
 * no tag yet, e.g. a freshly-opened bet slip). Deliberately NOT gated on
 * "field is empty/0", since not every site resets its bet slip to 0 on
 * open — some (e.g. playinrace.com) pre-populate it with the site's own
 * minimum stake, which would otherwise look "already touched" and never get
 * overwritten with the User's configured stake.
 *
 * displaySelectors (optional) mirrors the same fill onto a separate
 * cosmetic display element — some sites split the amount field into a real
 * (often hidden) submitted input plus a purely visual element driven by an
 * on-screen keypad, which our write to the real input doesn't update.
 */
export const buildFillAmountScript = (
  requestId: string,
  amountSelectors: string[],
  stake: number,
  displaySelectors: string[] = []
): string => `
(function () {
  var requestId = ${JSON.stringify(requestId)};
  var amountSelectors = ${JSON.stringify(amountSelectors)};
  var displaySelectors = ${JSON.stringify(displaySelectors)};
  window.__cricketTargetStake = ${JSON.stringify(stake)};
  ${POLL_HELPERS}

  function setFieldValue(el, value) {
    var strVal = String(value);

    // Non-input elements (span, div) used as custom stake displays —
    // e.g. 9wicket.com's <span id="stake" class="typeing"> which acts as
    // both the visual display and the source-of-truth read on submission.
    // Writing to .value would be a no-op on these elements; use textContent.
    if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') {
      el.textContent = strVal;
      return;
    }

    // AngularJS (1.x) sites run a $digest cycle immediately after any DOM
    // event and reset the input back to their model value — so setting
    // el.value and dispatching 'input' gets overwritten within milliseconds.
    // Updating ngModel directly writes into Angular's own model, so the
    // next $digest confirms our value instead of reverting it.
    try {
      if (window.angular) {
        var ngModel = window.angular.element(el).controller('ngModel');
        if (ngModel) {
          ngModel.$setViewValue(strVal);
          ngModel.$render();
          return;
        }
      }
    } catch (e) {}

    // React: bypass the patched prototype setter so React's internal
    // _valueTracker sees a real change and the subsequent input event
    // triggers a state update.
    var proto = Object.getPrototypeOf(el);
    var descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, strVal);
    } else {
      el.value = strVal;
    }
  }

  if (window.__cricketFillWatcherActive) {
    // New signal — immediately clear any "user was typing" guard so the
    // watcher refills on its next tick without waiting for the 3s timeout.
    for (var si = 0; si < amountSelectors.length; si++) {
      var ms = document.querySelectorAll(amountSelectors[si]);
      for (var mj = 0; mj < ms.length; mj++) {
        ms[mj].__cricketUserTyping = false;
        clearTimeout(ms[mj].__cricketUserTypingTimer);
      }
    }
    report(true, 'Background amount watcher already running, target stake updated');
    return;
  }
  window.__cricketFillWatcherActive = true;

  // Diagnostic: report every element each amount selector matches and its
  // current value — only when that set changes from the last tick, so it
  // logs once when a bet slip actually opens (fields appear) and again if
  // it meaningfully changes, instead of spamming every second or only
  // checking once at page load before the slip has even been opened.
  var lastDiagnostic = null;
  function logDiagnosticIfChanged() {
    var found = [];
    for (var i = 0; i < amountSelectors.length; i++) {
      var matches = document.querySelectorAll(amountSelectors[i]);
      for (var j = 0; j < matches.length; j++) {
        found.push(amountSelectors[i] + '[' + j + ']="' + matches[j].value + '"');
      }
    }
    var summary = found.length ? found.join(' | ') : 'no amount selector matched anything';
    if (summary === lastDiagnostic) return;
    lastDiagnostic = summary;
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify({
        source: 'cricket-page-debug',
        kind: 'amount-matches',
        message: summary
      }));
    }
  }

  setInterval(function () {
    logDiagnosticIfChanged();
    var el = queryFirstMatch(amountSelectors);
    if (!el) return;

    // For non-input elements (e.g. 9wicket's <span id="stake">) read
    // textContent instead of .value which is always undefined on spans.
    var current = (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')
      ? el.value
      : el.textContent;
    var target = window.__cricketTargetStake;
    if (String(current).trim() === String(target)) return;

    // Attach a one-time listener to detect genuine user keystrokes.
    // e.isTrusted is true only for real hardware key presses — our own
    // dispatchEvent('keyup') calls are NOT trusted and are ignored here,
    // so we never accidentally block our own fills.
    if (!el.__cricketListenerAttached) {
      el.__cricketListenerAttached = true;
      el.addEventListener('keydown', function (e) {
        if (!e.isTrusted) return;
        el.__cricketUserTyping = true;
        clearTimeout(el.__cricketUserTypingTimer);
        el.__cricketUserTypingTimer = setTimeout(function () {
          el.__cricketUserTyping = false;
        }, 3000);
      });
    }

    // Only skip if the user is actively typing — don't fight deliberate edits.
    // Everything else (site auto-reset after bet, Angular $digest overwrite,
    // DOM element reuse for a new bet slip) should always be refilled.
    if (el.__cricketUserTyping) return;

    el.focus();
    setFieldValue(el, target);
    // Fire every event type a site's framework might be listening on to
    // recognize the change (React/Angular typically want input/change;
    // some older jQuery/ng-model setups only re-validate on keyup/blur).
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('keyup', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));

    if (displaySelectors.length) {
      var displayEl = queryFirstMatch(displaySelectors);
      if (displayEl) {
        displayEl.textContent = String(target);
      }
    }
  }, ${WATCHER_INTERVAL_MS});

  report(true, 'Background amount watcher started');
})();
true;
`;

/**
 * Clicks the direction's button only. Run on a matching signal — the
 * amount is assumed to already be filled by buildFillAmountScript.
 *
 * When nativeTap is true the script does NOT call .click(). Instead it
 * scrolls the button into view, reads its viewport-center CSS coordinates and
 * devicePixelRatio, then postMessages them back so the React Native side can
 * dispatch a real MotionEvent — necessary for sites whose click handlers
 * reject synthetic events by checking event.isTrusted.
 */
export const buildClickButtonScript = (
  requestId: string,
  buttonSelectors: string[],
  confirmSelectors: string[] = [],
  nativeTap = false,
  amountSelectors: string[] = [],
  targetStake = 0
): string => `
(function () {
  var requestId = ${JSON.stringify(requestId)};
  var buttonSelector = ${JSON.stringify(buttonSelectors)};
  var confirmSelectors = ${JSON.stringify(confirmSelectors)};
  var nativeTapMode = ${nativeTap};
  var amountSelectors = ${JSON.stringify(amountSelectors)};
  var targetStake = ${JSON.stringify(targetStake)};
  ${POLL_HELPERS}

  // Fill the stake one final time immediately before clicking — some sites
  // reset or accumulate the input between watcher ticks, so the value at
  // click time can differ from what the watcher last set. This guarantees
  // the correct stake is submitted regardless of site-side interference.
  function ensureStake() {
    if (!amountSelectors.length || !targetStake) return;
    var el = queryFirstMatch(amountSelectors);
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;
    if (String(el.value).trim() === String(targetStake)) return;
    var proto = Object.getPrototypeOf(el);
    var desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) { desc.set.call(el, String(targetStake)); } else { el.value = String(targetStake); }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Some sites show a second "Bet Confirmation" modal with its own separate
  // confirm button after the main Place Bet click (e.g. lotusbook9.co's
  // ng-click="modalOptions.ok()" popup). Give it a short window to appear
  // and auto-click it too. No-ops immediately if this site has no such
  // modal (confirmSelectors empty) or it never appears within the budget —
  // never reported as a failure, since the main click already succeeded.
  function clickConfirmIfPresent() {
    if (!confirmSelectors.length) return;
    var attempts = 0;
    var timer = setInterval(function () {
      var el = queryFirstMatch(confirmSelectors);
      attempts += 1;
      if (el) {
        clearInterval(timer);
        el.click();
      } else if (attempts >= maxRetries) {
        clearInterval(timer);
      }
    }, retryIntervalMs);
  }

  findElement(buttonSelector)
    .then(function (buttonEl) {
      if (nativeTapMode) {
        if (buttonEl.disabled) buttonEl.disabled = false;
        buttonEl.removeAttribute('disabled');
        ensureStake();
        buttonEl.scrollIntoView({ block: 'center', inline: 'center' });
        setTimeout(function () {
          var rect = buttonEl.getBoundingClientRect();
          var cx = rect.left + rect.width / 2;
          var cy = rect.top + rect.height / 2;
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify({
              source: 'cricket-signal-automation',
              requestId: requestId,
              success: true,
              message: 'Native tap coordinates ready',
              nativeTapCoords: { x: cx, y: cy, dpr: window.devicePixelRatio || 1 }
            }));
          }
        }, 150);
        return;
      }

      // Standard synthetic click path
      if (buttonEl.disabled) buttonEl.disabled = false;
      buttonEl.removeAttribute('disabled');
      ensureStake();
      buttonEl.click();
      report(true, 'Button clicked');
      clickConfirmIfPresent();
    })
    .catch(function (err) {
      report(false, err && err.message ? err.message : 'Automation failed');
    });
})();
true;
`;
