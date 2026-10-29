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

  // Some sites (confirmed: strikerate365.com's Place Bet button) have zero
  // usable class/id — every button on the page shares the same bare markup.
  // A 'text:Exact Label' entry matches by exact trimmed visible text instead
  // of CSS, scanning <button> elements only. Falls back to a normal
  // querySelectorAll for every other selector.
  function matchesFor(sel) {
    if (sel.indexOf('text:') === 0) {
      var want = sel.slice(5);
      var all = document.querySelectorAll('button');
      var out = [];
      for (var k = 0; k < all.length; k++) {
        if ((all[k].textContent || '').trim() === want) out.push(all[k]);
      }
      return out;
    }
    return document.querySelectorAll(sel);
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
      var matches = matchesFor(selectors[i]);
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

  // For sites with a custom on-screen numpad (sky-exchange.com, 9wicket.com, etc.)
  // the stake is tracked in a JS-side variable that only updates when the numpad
  // buttons are *clicked* — writing to span.textContent directly never fires those
  // handlers, so Place Bet stays disabled.
  //
  // Strategy (in order of reliability):
  //   1. Coin preset — sites expose preset amounts as <a stake="N"> elements.
  //      Clicking the matching preset is the most reliable path since the site's
  //      own handler reads the stake attribute directly with no parsing required.
  //   2. Numpad digit buttons — clear the existing value with the backspace key
  //      then click each digit in sequence exactly as a real finger would.
  //
  // Returns true if the stake was successfully set via either path;
  // false means fall back to direct DOM write.
  function tryNumpadFill(targetStr) {
    // Use jQuery's .trigger() when available — it invokes jQuery-bound
    // handlers directly regardless of event.isTrusted, which is more
    // reliable than .click() for sites whose handlers check isTrusted
    // or use jQuery's internal event dispatch only.
    function jClick(el) {
      // Angular apps: clicks dispatched outside NgZone don't trigger change
      // detection even when the handler runs. Run inside NgZone if available.
      try {
        var tas = window.getAllAngularTestabilities && window.getAllAngularTestabilities();
        if (tas && tas.length > 0 && tas[0]._ngZone && tas[0]._ngZone.run) {
          tas[0]._ngZone.run(function () { el.click(); });
          return;
        }
      } catch (e) {}
      // jQuery sites (sky-exchange etc.): jQuery trigger fires jQuery handlers
      try {
        if (window.jQuery) { window.jQuery(el).trigger('click'); return; }
      } catch (e) {}
      el.click();
    }

    function diag(msg) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          source: 'cricket-page-debug',
          kind: 'numpad-fill',
          message: msg
        }));
      }
    }

    // ── Path 1: coin preset ──────────────────────────────────────────────────
    // Search within the VISIBLE coin-list container — SPAs cache old bet-slip
    // DOM copies, so document.querySelectorAll would find hidden presets first.
    // queryFirstMatch prefers visible elements the same way it does for span#stake.
    var coinContainer = queryFirstMatch(['#stakePopupList', 'ul.coin-list', '.coin-list']);
    var coinLinks = coinContainer
      ? coinContainer.querySelectorAll('a[stake], a[id^="selectStake_"], a[id^="selectStake"]')
      : document.querySelectorAll('#stakePopupList a[stake], ul.coin-list a[stake], a[id^="selectStake_"]');
    var presetUsed = false;
    for (var ci = 0; ci < coinLinks.length; ci++) {
      var cs = String(coinLinks[ci].getAttribute('stake') || coinLinks[ci].textContent).trim();
      if (cs === targetStr) {
        // Click the <a> and its <li> parent — Angular handlers may be on either.
        jClick(coinLinks[ci]);
        if (coinLinks[ci].parentElement) jClick(coinLinks[ci].parentElement);
        diag('coin preset clicked for ' + targetStr);
        presetUsed = true;
        break;
      }
    }

    // ── Path 2: numpad digit simulation ─────────────────────────────────────
    // Always run even when a coin preset was clicked — Angular sites may not
    // trigger change detection from a single coin-preset click, but rapid
    // numpad digit events (clear + retype) reliably update the internal model.
    // Use queryFirstMatch (visible-first) rather than document.querySelector —
    // the same SPA-caching issue that creates multiple span#stake copies also
    // creates multiple #numPad copies; the first one in DOM order is the old
    // hidden/empty bet slip, and we need the currently visible one.
    // button[aria-label="Clear stake"] = lotusbook9.art's clear key — an
    // icon-only button with no text content, so it can't be matched by the
    // 'C'-text fallback below like bsf111.com's clear key is.
    var backBtn = queryFirstMatch(['#delete', 'a.btn-delete', 'a[id="delete"]', 'button[aria-label="Clear stake"]']);
    // .animate-fade-up .grid.grid-cols-3 = bsf111.com's button-based numpad
    // .lotus-mobile-stake-keypad = lotusbook9.art's button-based numpad
    var numPad  = queryFirstMatch(['#numPad', 'ul.btn-tel', 'ul#numPad', '.animate-fade-up .grid.grid-cols-3', '.lotus-mobile-stake-keypad']);
    diag('numpad: ' + (numPad ? (numPad.id || numPad.className) : 'NOT FOUND') +
         ' | backBtn: ' + (backBtn ? (backBtn.id || backBtn.className) : 'NOT FOUND'));
    if (!numPad) return presetUsed;

    var liQSA   = numPad.querySelectorAll('li');
    var liGEBTN = numPad.getElementsByTagName('li');
    var aQSA    = numPad.querySelectorAll('a');
    var aGEBTN  = numPad.getElementsByTagName('a');

    // Pure char-code digit check — avoids any regex engine quirks
    function isDigitStr(s) {
      if (!s || s.length === 0 || s.length > 2) return false;
      for (var c = 0; c < s.length; c++) {
        var code = s.charCodeAt(c);
        if (code < 48 || code > 57) return false;
      }
      return true;
    }

    // Build digit map — click the <a> inside each <li>, not the <li> itself.
    // jQuery delegation handlers like $('#numPad').on('click','a',fn) match on
    // the event target, so clicking <li> never satisfies the 'a' selector and
    // the handler silently does nothing. Clicking the <a> bubbles correctly.
    var digitMap = {};
    var liSrc = liGEBTN.length ? liGEBTN : liQSA;
    for (var li = 0; li < liSrc.length; li++) {
      // innerEl = the <a> child; fall back to <li> if there is no child
      var innerEl = (liSrc[li].children && liSrc[li].children.length) ? liSrc[li].children[0] : liSrc[li];
      var stripped = (innerEl.textContent || '').replace(/\s/g, '');
      if (isDigitStr(stripped)) digitMap[stripped] = innerEl; // click <a>, not <li>
    }
    // Fallback: try <a> elements directly
    if (!Object.keys(digitMap).length) {
      var aSrc = aGEBTN.length ? aGEBTN : aQSA;
      for (var ai = 0; ai < aSrc.length; ai++) {
        var at = (aSrc[ai].textContent || '').replace(/\s/g, '');
        if (isDigitStr(at)) digitMap[at] = aSrc[ai];
      }
    }
    // Fallback: <button> elements (bsf111.com uses buttons, not li/a)
    if (!Object.keys(digitMap).length) {
      var btnEls = numPad.querySelectorAll('button');
      for (var bti = 0; bti < btnEls.length; bti++) {
        var btt = (btnEls[bti].textContent || '').replace(/\s/g, '');
        if (isDigitStr(btt)) digitMap[btt] = btnEls[bti];
      }
      // bsf111.com: "C" button clears the field (no separate backspace button).
      // Find it inside numPad and use as the clear target.
      if (!backBtn) {
        for (var cbi = 0; cbi < btnEls.length; cbi++) {
          if ((btnEls[cbi].textContent || '').trim() === 'C') {
            backBtn = btnEls[cbi];
            break;
          }
        }
      }
    }
    diag('digit keys: [' + Object.keys(digitMap).join(',') + '] | need: ' + targetStr);

    // Verify every character we need to type is present on the pad
    for (var ki = 0; ki < targetStr.length; ki++) {
      if (!digitMap[targetStr[ki]]) {
        diag('missing key: ' + targetStr[ki]);
        return presetUsed;
      }
    }

    // Clear existing value via backspace
    if (backBtn) {
      for (var bi = 0; bi < 10; bi++) jClick(backBtn);
    }

    // Type each digit — fires the site's own handlers and updates the
    // internal stake variable, which in turn enables the Place Bet button.
    for (var ti = 0; ti < targetStr.length; ti++) {
      jClick(digitMap[targetStr[ti]]);
    }
    diag('typed ' + targetStr + ' via numpad');
    return true;
  }

  if (window.__cricketFillWatcherActive) {
    // New signal — clear the "user was typing" guard AND force one unconditional
    // refill even if the field already shows the target value.  Some sites
    // (e.g. sky-exchange.com) pre-fill the stake input with their own minimum
    // bet equal to the user's configured stake, so the watcher's
    // "current === target → skip" guard would never fire the events the site
    // needs for its internal validation to enable the Place Bet button.
    window.__cricketForceNextRefill = true;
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
  // Expose numpad-fill for use by the click script — that script runs on the
  // signal and needs to fill the stake synchronously before clicking Place Bet.
  window.__cricketTryNumpadFill = tryNumpadFill;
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
        var isInputDiag = matches[j].tagName === 'INPUT' || matches[j].tagName === 'TEXTAREA';
        found.push(amountSelectors[i] + '[' + j + ']="' + (isInputDiag ? matches[j].value : matches[j].textContent.trim()) + '"');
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
    var isRealInput = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';
    // lotusbook9.art's stake field is a real <input> but readonly='' —
    // inputmode="none", so it can only ever be filled via its own numpad
    // (never by directly writing .value like a normal typable input).
    // Route readonly inputs through the same numpad-fill path as span/div
    // stake displays below, even though the tag itself is INPUT.
    var isInputEl = isRealInput && !el.readOnly;
    var current = isRealInput ? el.value : el.textContent;
    var target = window.__cricketTargetStake;
    var alreadyCorrect = String(current).trim() === String(target);

    // Computed once per tick, used in both alreadyCorrect and normal fill paths.
    var hasMobilePlus = !!document.querySelector('.mobile-input-plus.float-right');

    if (alreadyCorrect && (!window.__cricketForceNextRefill || !isInputEl)) {
      // For span/div stake displays: some sites (e.g. sky-exchange.com) pre-fill
      // the display element with the minimum bet as a hint, but the site's internal
      // JS variable (which actually gates Place Bet) starts at 0 until a real
      // numpad click fires.  Run the numpad fill exactly once per target value per
      // element so the internal variable is confirmed — but never on every tick,
      // since clearing and retyping needlessly would cause Place Bet to flicker.
      if (!isInputEl && el.__cricketLastNumpadFilled !== String(target)) {
        el.__cricketLastNumpadFilled = String(target);
        tryNumpadFill(String(target));
      }
      // Even when the primary (visible) element is correct, some sites render
      // multiple copies of the same stake field in the DOM simultaneously
      // (sky-exchange.com has 3 span#stake elements).  The site's click handler
      // may read from a different index than the visible one — e.g. jQuery's
      // $() always returns the first match in DOM order regardless of
      // visibility.  Fill every other matching instance that still shows the
      // wrong value so the handler finds the correct stake wherever it looks.
      for (var xi = 0; xi < amountSelectors.length; xi++) {
        var xm = document.querySelectorAll(amountSelectors[xi]);
        for (var xj = 0; xj < xm.length; xj++) {
          if (xm[xj] === el || xm[xj].__cricketUserTyping) continue;
          // r777.us: rate input is outside .mobile-input-plus.float-right; stake is inside.
          if (hasMobilePlus && !xm[xj].closest('.mobile-input-plus.float-right')) continue;
          // peach777.com: odds/run-line input is readonly+disabled; never overwrite it.
          if (xm[xj].readOnly || xm[xj].disabled) continue;
          var xIsInput = xm[xj].tagName === 'INPUT' || xm[xj].tagName === 'TEXTAREA';
          var xVal = xIsInput ? xm[xj].value : xm[xj].textContent;
          // General guard: skip inputs that currently hold a decimal odds value
          // (e.g. 1.76, 2.74) — never overwrite the rate/odds field.
          if (xIsInput && String(xVal).trim() !== '' && String(xVal).trim() !== String(target)) {
            var xNum = parseFloat(String(xVal).trim());
            if (!isNaN(xNum) && xNum > 1 && xNum < 300 && xNum % 1 !== 0) continue;
          }
          if (String(xVal).trim() !== String(target)) {
            setFieldValue(xm[xj], target);
            xm[xj].dispatchEvent(new Event('input', { bubbles: true }));
            xm[xj].dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
      }
      return;
    }
    if (window.__cricketForceNextRefill) window.__cricketForceNextRefill = false;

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
    // For span/div stake displays, use numpad simulation ONLY when the value is
    // wrong — never when it's already correct (clearing a valid pre-filled span
    // would break the site's internal stake state).  Fall back to DOM-write when
    // no keyboard widget is found (e.g. 9wicket.com reads span.textContent on
    // click so direct write is sufficient there).
    var usedNumpad = !isInputEl && !alreadyCorrect && tryNumpadFill(String(target));
    // For span/div stake displays: always also write textContent directly —
    // the numpad fill sets the site's internal JS variable, but the span
    // display may be reset or left empty by the site after button clicks.
    // For input elements: only write if numpad was not used.
    if (!usedNumpad || !isInputEl) {
      setFieldValue(el, target);
      // Fire every event type a site's framework might be listening on to
      // recognize the change (React/Angular typically want input/change;
      // some older jQuery/ng-model setups only re-validate on keyup/blur).
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('keyup', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
    }

    // Fill every other matching instance too — same reason as the
    // alreadyCorrect secondary-fill loop above.
    for (var yi = 0; yi < amountSelectors.length; yi++) {
      var ym = document.querySelectorAll(amountSelectors[yi]);
      for (var yj = 0; yj < ym.length; yj++) {
        if (ym[yj] === el || ym[yj].__cricketUserTyping) continue;
        if (hasMobilePlus && !ym[yj].closest('.mobile-input-plus.float-right')) continue;
        // peach777.com: odds/run-line input is readonly+disabled; never overwrite it.
        if (ym[yj].readOnly || ym[yj].disabled) continue;
        var yIsInput = ym[yj].tagName === 'INPUT' || ym[yj].tagName === 'TEXTAREA';
        var yVal = yIsInput ? ym[yj].value : ym[yj].textContent;
        if (yIsInput && String(yVal).trim() !== '' && String(yVal).trim() !== String(target)) {
          var yNum = parseFloat(String(yVal).trim());
          if (!isNaN(yNum) && yNum > 1 && yNum < 300 && yNum % 1 !== 0) continue;
        }
        if (String(yVal).trim() !== String(target)) {
          setFieldValue(ym[yj], target);
          ym[yj].dispatchEvent(new Event('input', { bubbles: true }));
          ym[yj].dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    }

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

  // Local to THIS script. The post-click verification called clean() from the
  // slip script, where it is defined. That threw a ReferenceError after the
  // click had already been dispatched, so report() never ran and every click
  // came back to the app as "Automation timed out waiting for page response".
  function clean(s) { return (s || '').replace(/\s+/g, ' ').trim(); }

  // Fill the stake one final time immediately before clicking — some sites
  // reset or accumulate the input between watcher ticks, so the value at
  // click time can differ from what the watcher last set. This guarantees
  // the correct stake is submitted regardless of site-side interference.
  function ensureStake() {
    if (!amountSelectors.length || !targetStake) return;
    var el = queryFirstMatch(amountSelectors);
    if (!el) return;
    // readonly inputs (e.g. lotusbook9.art) can only be filled via their own
    // numpad, same as a span/div display — see isInputEl in the watcher above.
    var isInput = (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && !el.readOnly;

    if (!isInput) {
      // Span/div stake display driven by a custom on-screen keypad.
      // Setting textContent alone won't update the site's internal stake
      // variable — only numpad button clicks do that. Use the shared helper
      // exposed by the fill-watcher script if available.
      if (typeof window.__cricketTryNumpadFill === 'function') {
        window.__cricketTryNumpadFill(String(targetStake));
      } else {
        // Fallback: write textContent + fire events (works for sites like
        // 9wicket that read span.textContent directly on Place Bet click).
        el.textContent = String(targetStake);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }

    var current = el.value;
    if (String(current).trim() === String(targetStake)) return;
    var proto = Object.getPrototypeOf(el);
    var desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) { desc.set.call(el, String(targetStake)); } else { el.value = String(targetStake); }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('keyup', { bubbles: true }));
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
        var stakeElN = amountSelectors.length ? queryFirstMatch(amountSelectors) : null;
        var nativeTapDelay = stakeElN &&
          stakeElN.tagName !== 'INPUT' && stakeElN.tagName !== 'TEXTAREA' &&
          typeof window.__cricketTryNumpadFill === 'function' ? 400 : 150;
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
        }, nativeTapDelay);
        return;
      }

      // Standard synthetic click path.
      // ensureStake() may run numpad simulation (async button clicks) for
      // span-type stake fields — give the site's handlers 400 ms to update
      // the internal stake variable before we click Place Bet.
      var stakeEl = amountSelectors.length ? queryFirstMatch(amountSelectors) : null;
      var needsNumpadDelay = stakeEl &&
        stakeEl.tagName !== 'INPUT' && stakeEl.tagName !== 'TEXTAREA' &&
        typeof window.__cricketTryNumpadFill === 'function';
      // Snapshot the slip so the click can be judged by what it changed
      // rather than by the fact that it was called. Reporting success the
      // instant .click() returns says only that the call was made: the site
      // may ignore it for a stake outside its limits, an expired slip or a
      // suspended market, and all three look identical from here.
      var slipBefore = (function () {
        var p = buttonEl.closest ? buttonEl.closest('div, form, section') : null;
        return p ? (p.innerText || '').replace(/\\s+/g, ' ').trim() : '';
      })();
      var wasDisabled = !!buttonEl.disabled || buttonEl.getAttribute('aria-disabled') === 'true';

      if (buttonEl.disabled) buttonEl.disabled = false;
      buttonEl.removeAttribute('disabled');
      ensureStake();
      setTimeout(function () {
        if (buttonEl.disabled) buttonEl.disabled = false;
        buttonEl.removeAttribute('disabled');
        buttonEl.click();
        clickConfirmIfPresent();

        // Give the site time to react, then describe what actually happened.
        setTimeout(function () {
          var body = (document.body ? document.body.innerText : '') || '';
          var slipAfter = (function () {
            var p = buttonEl.closest ? buttonEl.closest('div, form, section') : null;
            return p ? (p.innerText || '').replace(/\\s+/g, ' ').trim() : '';
          })();

          var processing = /being\\s*processed|please\\s*wait|placing|submitting/i.test(body);
          var gone = !document.body.contains(buttonEl);
          var changed = slipAfter !== slipBefore;

          // Anything the site said back, so a refusal is visible instead of
          // being reported as a successful click.
          // Only text the page EMITTED, not its own control labels. The first
          // run reported page says："MIN STAKE", which is the caption on a
          // button that is always present — a label is not a response, and
          // reporting one as the site's refusal is worse than reporting
          // nothing.
          var labels = [];
          var ctrls = document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]');
          for (var li = 0; li < ctrls.length; li++) {
            var lt = clean(ctrls[li].innerText || ctrls[li].value || '');
            if (lt) labels.push(lt.toLowerCase());
          }
          var noticeM = body.match(/[^.\\n]{0,80}(insufficient|suspended|not\\s*allowed|invalid|expired|rejected|declined|odds\\s*chang|price\\s*chang|try\\s*again|bet\\s*fail)[^.\\n]{0,80}/i);
          var notice = noticeM ? clean(noticeM[0]) : '';
          if (notice && labels.indexOf(notice.toLowerCase()) !== -1) notice = '';

          // Is the slip still offering a price the market actually has?
          //
          // The guard compares our own two readings of the slip, which both
          // show whatever price it was opened at. It cannot see the market
          // moving underneath, and a site will not honour a stale price — a
          // click on a dead price looks exactly like a click that failed.
          var priceNote = '';
          try {
            var slipM = slipAfter.match(/^(.{2,60}?)\\s*@\\s*(\\d{1,3}(?:\\.\\d{1,2})?)/);
            if (slipM) {
              var runner = clean(slipM[1]);
              var slipPrice = parseFloat(slipM[2]);
              var rows = document.querySelectorAll('tr, li, div');
              var live = [];
              for (var ri = 0; ri < rows.length && live.length < 4; ri++) {
                var rt = clean(rows[ri].innerText || '');
                if (rt.length < 6 || rt.length > 160) continue;
                if (rt.toLowerCase().indexOf(runner.toLowerCase()) !== 0) continue;
                if (/place\\s*bet|odd value/i.test(rt)) continue;
                var nums = rt.match(/\\b\\d{1,3}\\.\\d{1,2}\\b/g);
                if (nums && nums.length) live.push(nums.slice(0, 2).join('/'));
              }
              if (live.length) {
                priceNote = ' | slipPrice=' + slipPrice + ' marketNow=' + live.join(',');
                var still = live.join(',').indexOf(String(slipPrice)) !== -1;
                priceNote += ' stillOffered=' + still;
              } else {
                priceNote = ' | slipPrice=' + slipPrice + ' marketNow=unreadable';
              }
            }
          } catch (e) { priceNote = ' | priceCheck failed'; }

          var took = processing || gone;
          report(
            took,
            (took ? 'Place Bet accepted by page' : 'Place Bet click had NO visible effect')
              + ' | wasDisabled=' + wasDisabled
              + ' | slipChanged=' + changed
              + ' | processing=' + processing
              + ' | slipGone=' + gone
              + priceNote
              + (notice ? ' | page says: "' + notice + '"' : '')
          );
        }, 900);
      }, needsNumpadDelay ? 400 : 0);
    })
    .catch(function (err) {
      report(false, err && err.message ? err.message : 'Automation failed');
    });
})();
true;
`;

/**
 * Phase 2, step 1: report what the page says about already-placed bets.
 *
 * This REPORTS ONLY. It clicks nothing and cancels nothing.
 *
 * The question it exists to answer is whether cancellation is possible at all.
 * On an exchange an UNMATCHED bet can be withdrawn through the site's own
 * control; a MATCHED one is a live contract and cannot be cancelled by us, by
 * the site, or by anyone. Device testing showed the exchange accepts the bet
 * before its "processing" countdown even begins, so interrupting the network
 * cannot cancel anything — the site's own cancel control is the only remaining
 * route, and it only exists for unmatched bets.
 *
 * Selectors are deliberately NOT assumed. Every site here renders open bets
 * differently and guessing produced nothing but dead selector lists on the
 * stake work, so this walks the DOM and reports what is actually present.
 */
export const buildInspectOpenBetsScript = (requestId: string): string => `
(function() {
  function post(payload) {
    window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({
      source: 'cricket-signal-automation',
      requestId: ${JSON.stringify(requestId)}
    }, payload)));
  }

  function cssPath(el) {
    var parts = [];
    while (el && el.nodeType === 1 && parts.length < 5) {
      var s = el.tagName.toLowerCase();
      if (el.id) { parts.unshift(s + '#' + el.id); break; }
      if (el.className && typeof el.className === 'string') {
        var c = el.className.trim().split(/\\s+/).slice(0, 3).join('.');
        if (c) s += '.' + c;
      }
      parts.unshift(s);
      el = el.parentElement;
    }
    return parts.join(' > ');
  }

  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var st = window.getComputedStyle(el);
    return st.visibility !== 'hidden' && st.display !== 'none' && st.opacity !== '0';
  }

  function clip(s, n) { s = (s || '').replace(/\\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n) + '...' : s; }

  try {
    // 1. Wording. "unmatched" is checked before "matched" because the former
    //    contains the latter as a substring and would otherwise be miscounted.
    var body = document.body ? (document.body.innerText || '') : '';
    var words = ['unmatched', 'matched', 'pending', 'open bets', 'my bets', 'cancel'];
    var statusWords = [];
    for (var w = 0; w < words.length; w++) {
      var word = words[w];
      var re = new RegExp(word.replace(/ /g, '\\\\s+'), 'gi');
      var hits = body.match(re);
      if (!hits || !hits.length) continue;
      var at = body.toLowerCase().indexOf(word.toLowerCase());
      statusWords.push({
        word: word,
        count: hits.length,
        nearbyText: clip(body.slice(Math.max(0, at - 60), at + 90), 150)
      });
    }

    // 2. Anything that could cancel a bet.
    var cancelControls = [];
    var clickable = document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"], span[onclick], div[onclick]');
    for (var i = 0; i < clickable.length && cancelControls.length < 25; i++) {
      var el = clickable[i];
      var label = (el.innerText || el.value || el.getAttribute('title') || el.getAttribute('aria-label') || '');
      if (!/cancel|remove|delete|void|withdraw/i.test(label + ' ' + (el.className || '') + ' ' + (el.id || ''))) continue;
      cancelControls.push({
        selector: cssPath(el),
        label: clip(label, 50),
        visible: visible(el),
        disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true'
      });
    }

    // 3. Containers that look like a list of placed bets: several sibling rows
    //    whose combined text mentions a stake and odds.
    var candidates = [];
    var all = document.querySelectorAll('table, tbody, ul, div');
    for (var j = 0; j < all.length && candidates.length < 15; j++) {
      var c = all[j];
      if (!visible(c)) continue;
      var rows = c.children;
      if (rows.length < 1 || rows.length > 40) continue;
      var txt = (c.innerText || '');
      if (txt.length < 10 || txt.length > 4000) continue;
      if (!/matched|unmatched|stake|odds|back|lay|bet/i.test(txt)) continue;
      // Keep the tightest container: skip if an already-recorded candidate sits inside this one.
      var isAncestor = false;
      for (var k = 0; k < candidates.length; k++) {
        if (candidates[k]._el && c.contains(candidates[k]._el)) { isAncestor = true; break; }
      }
      if (isAncestor) continue;
      candidates.push({ _el: c, selector: cssPath(c), rowCount: rows.length, sampleText: clip(txt, 320) });
    }
    for (var m = 0; m < candidates.length; m++) delete candidates[m]._el;

    post({
      success: true,
      message: 'open-bets inspection complete',
      data: { candidates: candidates, cancelControls: cancelControls, statusWords: statusWords, pageUrl: location.href }
    });
  } catch (e) {
    post({ success: false, message: 'inspection failed: ' + (e && e.message ? e.message : String(e)) });
  }
})();
true;
`;

/**
 * Phase 2: read already-placed bets as structured rows.
 *
 * Read-only. Clicks nothing.
 *
 * `matched` is null whenever the row does not state its status plainly. That
 * null is load-bearing: an unreadable row is NOT an unmatched one, and
 * treating the two alike would mean aiming a cancel click at a live contract.
 */
export const buildReadOpenBetsScript = (requestId: string): string => `
(function() {
  function post(payload) {
    window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({
      source: 'cricket-signal-automation',
      requestId: ${JSON.stringify(requestId)}
    }, payload)));
  }
  function cssPath(el) {
    var parts = [];
    while (el && el.nodeType === 1 && parts.length < 6) {
      var s = el.tagName.toLowerCase();
      if (el.id) { parts.unshift(s + '#' + CSS.escape(el.id)); break; }
      var p = el.parentElement;
      if (p) {
        var same = Array.prototype.filter.call(p.children, function(c) { return c.tagName === el.tagName; });
        if (same.length > 1) s += ':nth-of-type(' + (Array.prototype.indexOf.call(same, el) + 1) + ')';
      }
      parts.unshift(s);
      el = p;
    }
    return parts.join(' > ');
  }
  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var st = window.getComputedStyle(el);
    return st.visibility !== 'hidden' && st.display !== 'none' && st.opacity !== '0';
  }
  function clean(s) { return (s || '').replace(/\\s+/g, ' ').trim(); }

  try {
    // Rows: elements whose own text names a stake/odds and reads like one bet.
    var rows = [];
    var all = document.querySelectorAll('tr, li, div');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!visible(el)) continue;
      var t = clean(el.innerText || '');
      if (t.length < 8 || t.length > 300) continue;
      // must look like a bet: a decimal price AND an integer amount
      if (!/\\d+\\.\\d{1,2}/.test(t)) continue;
      if (!/\\b\\d{2,}\\b/.test(t)) continue;
      if (!/matched|unmatched|back|lay|stake|odds|bet/i.test(t)) continue;
      // Exclude the bet SLIP and live market rows. The slip looks very much
      // like a placed bet - same selection, same price, same stake - but it is
      // an unsubmitted form, and reporting it as a placed bet would tell the
      // user a bet exists when it may not. A slip carries a place/clear
      // control or an editable amount; a market row carries a price button.
      if (/place\\s*bet|min stake|max stake|edit stake|clear|being processed|please wait/i.test(t)) continue;
      if (el.querySelector('input:not([readonly]):not([disabled]), textarea')) continue;
      // Distinguishing a placed bet from a live market row.
      //
      // Requiring a matched/unmatched word was wrong: mahakal365's OPEN BETS
      // list has no status column at all, only Back (Bet for) | Odds | Stake,
      // so that rule found nothing on the very page it was meant to read.
      //
      // What a bet row does carry is an explicit BACK/LAY side token, which a
      // market row does not, plus a stake written to two decimals. Either that
      // or an outright status word is accepted.
      var isBetRow = /^\\s*(back|lay)\\b/i.test(t) && /\\d+\\.\\d{2}\\s*$/.test(t);
      if (!isBetRow && !/matched|unmatched/i.test(t)) continue;
      // A live market row carries a traded volume (144K, 1049K, 6680K) beside
      // its prices; a record of a placed bet does not. This is what separates
      // the two on a page where both are visible at once.
      if (/\\b\\d+(?:\\.\\d+)?[KM]\\b/.test(t)) continue;
      // keep the innermost: skip if this element contains an already-kept row
      var containsKept = false;
      for (var k = 0; k < rows.length; k++) { if (el.contains(rows[k]._el)) { containsKept = true; break; } }
      if (containsKept) continue;
      rows.push({ _el: el, text: t });
      if (rows.length > 40) break;
    }

    var bets = [];
    for (var r = 0; r < rows.length; r++) {
      var el2 = rows[r]._el, txt = rows[r].text, low = txt.toLowerCase();

      // "unmatched" contains "matched"; test the negative form first or every
      // unmatched bet reads as matched.
      var matched = null;
      if (/unmatched|un-matched|pending/.test(low)) matched = false;
      else if (/matched/.test(low)) matched = true;

      // "BACK Bangladesh Match Odds 1.67 100.00" — the trailing pair is
      // odds then stake. Taking the first decimal found would read the odds
      // as the stake on every row of this layout.
      var pair = txt.match(/(\\d{1,4}(?:\\.\\d{1,2})?)\\s+(\\d{1,7}\\.\\d{2})\\s*$/);
      var oddsM = pair ? [null, pair[1]] : txt.match(/@\\s*(\\d{1,3}(?:\\.\\d{1,2})?)/) || txt.match(/\\b(\\d{1,3}\\.\\d{1,2})\\b/);
      var stakeM = pair ? [null, pair[2]] : txt.match(/\\b(\\d{2,7})(?:\\.\\d{1,2})?\\b/);

      // A cancel control belonging to THIS row only. A page-level cancel
      // button would cancel the wrong thing.
      var cancelSel = null;
      var btns = el2.querySelectorAll('button, a, [role="button"], input[type="button"], span[onclick], i');
      for (var b = 0; b < btns.length; b++) {
        var lab = (btns[b].innerText || btns[b].value || btns[b].getAttribute('title') || btns[b].getAttribute('aria-label') || '') + ' ' + (btns[b].className || '');
        if (!/cancel|remove|delete|void|withdraw|times|close/i.test(lab)) continue;
        if (!visible(btns[b])) continue;
        if (btns[b].disabled) continue;
        cancelSel = cssPath(btns[b]);
        break;
      }

      bets.push({
        selection: clean(
          txt.replace(/^\\s*(back|lay)\\b/i, '')
             .replace(/\\d[\\d.,\\s]*$/, '')
             .replace(/match odds|bookmaker|fancy/i, '')
        ).slice(0, 60),
        odds: oddsM ? parseFloat(oddsM[1]) : null,
        stake: stakeM ? parseFloat(stakeM[1]) : null,
        matched: matched,
        cancelSelector: cancelSel,
        rowText: txt.slice(0, 220)
      });
    }

    // Does the page even show a bets view right now? Distinguishes "no bets"
    // from "the open-bets panel is not open", which mean very different things.
    // "OPEN BETS" appears on a button whether or not the list is showing, so
    // the button's own text cannot be the signal. Require the status wording
    // that only an actual list of bets renders.
    var pageText = (document.body ? document.body.innerText : '') || '';
    //
    // Deliberately independent of what the row filter found. Including
    // "bets.length > 0" made this self-fulfilling: a false positive from the
    // row filter turned viewOpen true because of itself, so the one check
    // that should have caught a misread could never fire. The list must be
    // evidenced by the page's own wording, not by our reading of it.
    var viewOpen = /\\b(un)?matched\\b/i.test(pageText)
      || /bet\\s*for[\\s\\S]{0,40}odds[\\s\\S]{0,40}stake/i.test(pageText);

    post({
      success: true,
      message: 'read ' + bets.length + ' bet row(s)' + (viewOpen ? '' : ' (no open-bets view on screen)')
        + (bets.length ? ' | rows: ' + bets.map(function (b) { return '"' + (b.rowText || '').slice(0, 50) + '"'; }).join(' ') : ''),
      data: { bets: bets, listFound: bets.length > 0, viewOpen: viewOpen, pageUrl: location.href }
    });
  } catch (e) {
    post({ success: false, message: 'read failed: ' + (e && e.message ? e.message : String(e)) });
  }
})();
true;
`;

/**
 * Phase 2: click one specific cancel control, then VERIFY.
 *
 * The click alone proves nothing — sites routinely ignore a cancel on a bet
 * that matched in the meantime, and still animate the button. So the row count
 * is compared before and after, and `verifiedGone` is only true when the row
 * actually disappeared. Anything else is reported as unverified rather than as
 * success.
 */
export const buildCancelBetScript = (requestId: string, cancelSelector: string): string => `
(function() {
  function post(payload) {
    window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({
      source: 'cricket-signal-automation',
      requestId: ${JSON.stringify(requestId)}
    }, payload)));
  }
  function countRows() {
    var n = 0, all = document.querySelectorAll('tr, li, div');
    for (var i = 0; i < all.length; i++) {
      var t = (all[i].innerText || '').replace(/\\s+/g, ' ').trim();
      if (t.length < 8 || t.length > 300) continue;
      if (!/\\d+\\.\\d{1,2}/.test(t)) continue;
      if (!/matched|unmatched|back|lay|stake/i.test(t)) continue;
      n++;
    }
    return n;
  }
  try {
    var sel = ${JSON.stringify(cancelSelector)};
    var el = document.querySelector(sel);
    if (!el) { post({ success: false, message: 'cancel control no longer on page', data: { clicked: false, verifiedGone: null, remaining: countRows(), message: 'control missing' } }); return; }

    var before = countRows();
    el.click();

    // Give the site time to send its request and re-render before judging.
    setTimeout(function() {
      var after = countRows();
      var gone = after < before;
      post({
        success: gone,
        message: gone ? 'cancel verified: row removed' : 'clicked, but the bet is still listed',
        data: { clicked: true, verifiedGone: gone, remaining: after, message: 'rows ' + before + ' -> ' + after }
      });
    }, 1500);
  } catch (e) {
    post({ success: false, message: 'cancel failed: ' + (e && e.message ? e.message : String(e)) });
  }
})();
true;
`;

/**
 * Read the open bet slip's own details, so an attempt can be fingerprinted by
 * what it actually bet on rather than by stake alone.
 *
 * Must run BEFORE the Place Bet click: most sites clear or collapse the slip
 * once the bet is away, and afterwards there is nothing left to read.
 *
 * Read-only.
 */
export const buildReadBetSlipScript = (requestId: string): string => `
(function() {
  function post(payload) {
    window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({
      source: 'cricket-signal-automation',
      requestId: ${JSON.stringify(requestId)}
    }, payload)));
  }
  function clean(s) { return (s || '').replace(/\\s+/g, ' ').trim(); }
  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var st = window.getComputedStyle(el);
    return st.visibility !== 'hidden' && st.display !== 'none';
  }
  try {
    // The slip is the smallest visible block that holds both a price and a
    // Place Bet control.
    // The block must carry the "<selection> @ <price>" line as well as the
    // Place Bet control. Choosing merely the smallest block containing
    // "Place Bet" lands on the footer, whose only numbers are the profit and
    // the stake - which is how a profit of 460.00 was once recorded as odds.
    var best = null, bestLen = 1e9;
    var all = document.querySelectorAll('div, section, form, table');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!visible(el)) continue;
      var t = clean(el.innerText || '');
      if (t.length < 15 || t.length > 1200) continue;
      if (!/place\\s*bet/i.test(t)) continue;
      if (!/@\\s*\\d{1,3}(?:\\.\\d{1,2})?/.test(t)) continue;
      if (t.length < bestLen) { best = el; bestLen = t.length; }
    }
    if (!best) {
      // Fall back to the "@" line on its own; better no slip than a wrong one.
      var atEls = document.querySelectorAll('div, span, p, td');
      for (var q = 0; q < atEls.length; q++) {
        var qt = clean(atEls[q].innerText || '');
        if (qt.length > 80 || !/@\\s*\\d{1,3}(?:\\.\\d{1,2})?/.test(qt)) continue;
        if (!visible(atEls[q])) continue;
        if (qt.length < bestLen) { best = atEls[q]; bestLen = qt.length; }
      }
    }
    if (!best) { post({ success: false, message: 'no bet slip visible' }); return; }

    var text = clean(best.innerText || '');
    // Odds: prefer a value shown next to an "@" or in an odds field.
    // Only the "@ price" form. A bare decimal in this block is just as likely
    // to be the profit or the stake.
    var oddsM = text.match(/@\\s*(\\d{1,3}(?:\\.\\d{1,2})?)/);
    // Selection: the first line that is not a number or a known label.
    // The selection is whatever sits immediately before the "@".
    var selection = '';
    // Use the LINE that carries the "@". Scanning the flattened text matches
    // from its leftmost position, which swept in the event name and produced
    // "Bangladesh v West Indies The Draw" for a bet on The Draw - and that
    // would then match the wrong row, since "Bangladesh" is its longest word.
    var rawLines = (best.innerText || '').split(/\\n+/);
    for (var a = 0; a < rawLines.length; a++) {
      var RL = clean(rawLines[a]);
      var mm = RL.match(/^(.{2,60}?)\\s*@\\s*\\d/);
      if (mm) { selection = clean(mm[1]); break; }
    }
    if (!selection) {
      var selM = text.match(/([A-Za-z][A-Za-z0-9 .'&\\/-]{2,60}?)\\s*@\\s*\\d/);
      if (selM) selection = clean(selM[1]);
    }
    if (!selection) {
      var lines = (best.innerText || '').split(/\\n+/);
      for (var j = 0; j < lines.length; j++) {
        var L = clean(lines[j]);
        if (!L || L.length < 3 || L.length > 70) continue;
        if (/^[\\d.,+\\-\\s]+$/.test(L)) continue;
        if (/odd value|amount|place bet|stake|clear|min|max|edit|processed|please wait|profit|total/i.test(L)) continue;
        selection = L;
        break;
      }
    }
    // Side (BACK / LAY).
    //
    // Only from wording the slip itself states unambiguously. On the sites
    // inspected it states none, so this is usually null and the tap capture
    // below is what actually answers it. Column headings are not consulted:
    // "not solely from headings" in practice means not from headings at all,
    // since a heading is present whichever cell was tapped.
    var side = null;
    if (/\\blay\\b/i.test(text) && !/\\bback\\b/i.test(text)) side = 'LAY';
    else if (/\\bback\\b/i.test(text) && !/\\blay\\b/i.test(text)) side = 'BACK';

    var capture = null;
    try { capture = window.__cricketSideCapture || null; } catch (e) { capture = null; }

    // Is the price on the slip still one the market is offering?
    //
    // The slip keeps whatever price it was opened at and does not refresh, so
    // comparing the slip with itself can never detect the market moving. An
    // exchange will not honour a dead price: the click is simply ignored,
    // which is indistinguishable from a click that never landed.
    var priceLive = null;
    var marketPrices = '';
    try {
      var sm2 = text.match(/^(.{2,60}?)\\s*@\\s*(\\d{1,3}(?:\\.\\d{1,2})?)/);
      if (!sm2) {
        var ln = (best.innerText || '').split(/\\n+/);
        for (var z = 0; z < ln.length; z++) {
          var zm = clean(ln[z]).match(/^(.{2,60}?)\\s*@\\s*(\\d{1,3}(?:\\.\\d{1,2})?)/);
          if (zm) { sm2 = zm; break; }
        }
      }
      if (sm2) {
        var runner2 = clean(sm2[1]).toLowerCase();
        var want = parseFloat(sm2[2]);
        var rws = document.querySelectorAll('tr, li, div');
        var seen = [];
        for (var q = 0; q < rws.length && seen.length < 4; q++) {
          var qt = clean(rws[q].innerText || '');
          if (qt.length < 6 || qt.length > 160) continue;
          if (qt.toLowerCase().indexOf(runner2) !== 0) continue;
          if (/place\\s*bet|odd value/i.test(qt)) continue;
          var ns = qt.match(/\\b\\d{1,3}\\.\\d{1,2}\\b/g);
          if (ns && ns.length) seen.push(ns.slice(0, 2).join('/'));
        }
        if (seen.length) {
          marketPrices = seen.join(',');
          priceLive = marketPrices.split(/[,/]/).some
            ? marketPrices.split(/[,/]/).indexOf(String(want)) !== -1
            : false;
        }
      }
    } catch (e) { priceLive = null; }

    post({
      success: true,
      message: 'slip read',
      data: {
        selection: selection,
        odds: oddsM ? parseFloat(oddsM[1]) : null,
        side: side,
        sideCapture: capture,
        priceLive: priceLive,
        marketPrices: marketPrices,
        stakeOnSlip: (function () {
          var sm = text.match(/total\\s*amount[^0-9]{0,20}(\\d{1,7}(?:\\.\\d{1,2})?)/i);
          return sm ? parseFloat(sm[1]) : null;
        })(),
        slipText: text.slice(0, 200)
      }
    });
  } catch (e) {
    post({ success: false, message: 'slip read failed: ' + (e && e.message ? e.message : String(e)) });
  }
})();
true;
`;

/**
 * Identify which market the currently-open bet slip belongs to.
 *
 * Read-only.
 *
 * The slip itself does not name its market on the sites inspected, but it is
 * rendered INSIDE the market's own section, so the nearest ancestor carrying a
 * recognised market heading identifies it. Where no such heading is found the
 * answer is null — which callers must treat as "unknown", never as a default.
 *
 * Confidence is reported alongside the type, because this has only been
 * verified against one site's DOM and the app targets around forty skins. A
 * caller that cannot tolerate a wrong answer should require 'high'.
 */
export const buildDetectMarketTypeScript = (requestId: string): string => `
(function() {
  function post(payload) {
    window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({
      source: 'cricket-signal-automation',
      requestId: ${JSON.stringify(requestId)}
    }, payload)));
  }
  function clean(s) { return (s || '').replace(/\\s+/g, ' ').trim(); }
  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    var st = window.getComputedStyle(el);
    return st.visibility !== 'hidden' && st.display !== 'none';
  }

  // Headings as the sites write them. Order matters: the more specific label
  // must be tested first, since "match odds" would otherwise also satisfy a
  // bare "odds" test.
  var MARKETS = [
    { type: 'MATCH_ODDS', re: /\\bmatch\\s*odds\\b/i },
    { type: 'BOOKMAKER', re: /\\bbook\\s*maker\\b|\\bbookmaker\\b/i },
    { type: 'FANCY',     re: /\\bfancy\\b|\\bsession\\b/i },
    { type: 'TIED_MATCH',re: /\\btied\\s*match\\b/i },
    { type: 'WINNER',    re: /\\bwinner\\b|\\bto\\s*win\\b/i }
  ];

  try {
    // Locate the open slip: smallest visible block holding a Place Bet control
    // and a "<selection> @ <price>" line.
    var slip = null, slipLen = 1e9;
    var all = document.querySelectorAll('div, section, form, table');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!visible(el)) continue;
      var t = clean(el.innerText || '');
      if (t.length < 15 || t.length > 1200) continue;
      if (!/place\\s*bet/i.test(t)) continue;
      if (!/@\\s*\\d{1,3}(?:\\.\\d{1,2})?/.test(t)) continue;
      if (t.length < slipLen) { slip = el; slipLen = t.length; }
    }
    if (!slip) { post({ success: false, message: 'no open bet slip' }); return; }

    // Walk up. The first ancestor whose text begins with a market heading -
    // and which is not simply the whole page - names the market.
    var node = slip.parentElement, depth = 0, found = null, heading = '';
    while (node && depth < 12) {
      var nt = clean(node.innerText || '');
      // Ignore containers so large they are effectively the page: they would
      // match every heading at once and tell us nothing.
      if (nt.length < 4000) {
        for (var m = 0; m < MARKETS.length; m++) {
          if (MARKETS[m].re.test(nt)) {
            // Only accept when exactly one market heading is present, so a
            // container spanning two markets cannot be read as either.
            var hits = 0;
            for (var k = 0; k < MARKETS.length; k++) if (MARKETS[k].re.test(nt)) hits++;
            if (hits === 1) {
              found = MARKETS[m].type;
              heading = nt.slice(0, 60);
            }
            break;
          }
        }
      }
      if (found) break;
      node = node.parentElement;
      depth++;
    }

    post({
      success: true,
      message: found ? 'market: ' + found : 'market could not be identified',
      data: {
        marketType: found,
        confidence: found ? (depth <= 4 ? 'high' : 'low') : 'none',
        heading: heading,
        depth: depth
      }
    });
  } catch (e) {
    post({ success: false, message: 'market detect failed: ' + (e && e.message ? e.message : String(e)) });
  }
})();
true;
`;

/**
 * Install a listener that records which BACK/LAY cell the user tapped.
 *
 * The bet slip on these sites does not state the side anywhere — it shows only
 * "<selection> @ <price>" — so reading the slip can never answer it. The side
 * is only knowable at the moment the odds cell is tapped, which is what this
 * captures.
 *
 * Side is taken ONLY from indicators the cell itself carries: the
 * data-odd-type attribute, or a back/lay class on the cell or a close
 * ancestor. Both conventions are already proven on these skins by the
 * sibling chrome extension. Column position is deliberately NOT used: a
 * mis-ordered or single-column layout would silently produce the wrong side,
 * and the wrong side is a bet in the opposite direction.
 *
 * Installed once per page load, so navigation or reload discards whatever was
 * captured, which is exactly the staleness behaviour required.
 */
export const buildSideCaptureScript = (requestId: string): string => `
(function() {
  function post(payload) {
    window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({
      source: 'cricket-signal-automation',
      requestId: ${JSON.stringify(requestId)}
    }, payload)));
  }
  try {
    if (window.__cricketSideCaptureInstalled) {
      post({ success: true, message: 'side capture already installed' });
      return;
    }
    window.__cricketSideCaptureInstalled = true;
    window.__cricketSideCapture = null;

    function clean(s) { return (s || '').replace(/\\s+/g, ' ').trim(); }

    // 1. data-odd-type="back|lay" — the strongest signal, used verbatim.
    function fromDataAttr(el) {
      for (var n = el, d = 0; n && d < 6; n = n.parentElement, d++) {
        if (!n.getAttribute) continue;
        var t = (n.getAttribute('data-odd-type') || n.getAttribute('data-side') || n.getAttribute('data-bet-type') || '').trim().toLowerCase();
        if (t === 'back' || t === 'lay') return { side: t.toUpperCase(), via: 'data-odd-type', node: n };
      }
      return null;
    }

    // 2. A back/lay class on the cell or a close ancestor, including the
    //    numbered variants (back1, lay2) these templates use for price depth.
    function fromClass(el) {
      for (var n = el, d = 0; n && d < 6; n = n.parentElement, d++) {
        var cls = (n.className && typeof n.className === 'string') ? n.className.toLowerCase() : '';
        if (!cls) continue;
        var isBack = /\\bback\\d?\\b/.test(cls) || /\\bbg[-_]back\\b/.test(cls);
        var isLay  = /\\blay\\d?\\b/.test(cls)  || /\\bbg[-_]lay\\b/.test(cls);
        // Both present means the class is on a container holding each side;
        // that tells us nothing about which was tapped.
        if (isBack && !isLay) return { side: 'BACK', via: 'class', node: n };
        if (isLay && !isBack) return { side: 'LAY', via: 'class', node: n };
      }
      return null;
    }

    // A runner name, as opposed to the numbers that surround it.
    //
    // Rejecting "purely numeric" text is not enough: the volume beside each
    // price reads "1868K", "166K", "9K", which contains a letter and so passed
    // that test, and a capture whose selection is a volume can never match the
    // slip. A name must therefore carry real letters and must not be a bare
    // number with a magnitude suffix or a signed P&L figure.
    function looksLikeName(t) {
      if (!t || t.length < 3 || t.length > 60) return false;
      if (/^[\\d.,%+\\-\\s]+$/.test(t)) return false;          // 1.67, -62.00
      if (/^[+-]?[\\d.,]+\\s*[KkMm]$/.test(t)) return false;     // 1868K, 2.4M
      if (/^[+-][\\d.,]+$/.test(t)) return false;                // +100, -62
      var letters = (t.match(/[A-Za-z]/g) || []).length;
      if (letters < 3) return false;                           // needs real words
      // Reject the column headings themselves: they sit in the same subtree
      // and would otherwise be taken as the runner.
      if (/^(back|lay|odds|stake|market|min|max)$/i.test(t)) return false;
      return true;
    }

    function selectionFor(el) {
      for (var n = el, d = 0; n && d < 8; n = n.parentElement, d++) {
        var t = (n.innerText || '');
        if (!t) continue;
        var lines = t.split(/\\n+/);
        for (var i = 0; i < lines.length; i++) {
          var cand = clean(lines[i]);
          if (looksLikeName(cand)) return cand;
        }
      }
      return '';
    }

    document.addEventListener('click', function (ev) {
      try {
        var el = ev.target;
        if (!el || !el.getAttribute) return;
        var hit = fromDataAttr(el) || fromClass(el);
        if (!hit) return;

        // Price from the tapped cell itself, so the capture is tied to the
        // exact price offered rather than to whatever the row shows elsewhere.
        var cellText = clean(hit.node.innerText || el.innerText || '');
        var priceM = cellText.match(/\\b(\\d{1,3}(?:\\.\\d{1,2})?)\\b/);

        // Keep the raw evidence. The side is the one field whose wrongness
        // would be invisible in the result, so the attributes and classes it
        // was derived from are recorded for audit rather than trusted blind.
        var chain = [];
        for (var cn = el, cd = 0; cn && cd < 6; cn = cn.parentElement, cd++) {
          chain.push(
            (cn.tagName || '?').toLowerCase() +
            (cn.className && typeof cn.className === 'string' ? '.' + cn.className.trim().slice(0, 60) : '') +
            (cn.getAttribute && cn.getAttribute('data-odd-type') ? '[data-odd-type=' + cn.getAttribute('data-odd-type') + ']' : '')
          );
        }

        window.__cricketSideCapture = {
          side: hit.side,
          via: hit.via,
          selection: selectionFor(el),
          odds: priceM ? parseFloat(priceM[1]) : null,
          at: Date.now(),
          debug: {
            tapped: clean((el.innerText || '').slice(0, 40)),
            matchedOn: (hit.node.className && typeof hit.node.className === 'string') ? hit.node.className.slice(0, 80) : '',
            chain: chain.join(' < ')
          }
        };
      } catch (e) { /* a capture failure must never break the page */ }
    }, true); // capture phase: runs before the site's own handler can stop it

    post({ success: true, message: 'side capture installed' });
  } catch (e) {
    post({ success: false, message: 'side capture failed: ' + (e && e.message ? e.message : String(e)) });
  }
})();
true;
`;
