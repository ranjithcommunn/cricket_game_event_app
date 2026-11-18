import { PixelRatio } from 'react-native';
import { WebViewMessageEvent } from 'react-native-webview';
import { SelectorProfile } from '../config/selectorProfiles';
import { Direction } from '../types';
import {
  buildFillAmountScript,
  buildClickButtonScript,
  buildInspectOpenBetsScript,
  buildReadOpenBetsScript,
  buildCancelBetScript,
  buildReadBetSlipScript,
  buildDetectMarketTypeScript,
  buildSideCaptureScript,
} from './buildInjectionScript';
import { getWebViewRef, measureWebView } from './webviewRefRegistry';
import { tapAt } from './nativeTap';
import {
  AutomationMessage,
  AutomationResult,
  PageDebugMessage,
  OpenBetsReport,
  OpenBetsRead,
  CancelResult,
  BetSlipRead,
  MarketTypeRead,
} from './types';

const RESPONSE_TIMEOUT_MS = 5000;

interface PendingRequest {
  resolve: (result: AutomationResult) => void;
  timeoutHandle: ReturnType<typeof setTimeout>;
}

const pendingRequests = new Map<string, PendingRequest>();

/**
 * Count of Place Bet clicks actually dispatched into the page.
 *
 * Incremented inside triggerAutomation, at the only point a click is sent, so
 * "the attempt aborted" and "no click was dispatched" become two independent
 * facts rather than one claim. During the internet-off test this is the
 * evidence: the counter must not move.
 */
let placeClickDispatches = 0;
export const getPlaceClickCount = (): number => placeClickDispatches;

let requestCounter = 0;
const generateRequestId = (): string => `req_${Date.now()}_${requestCounter++}`;

const runScript = (
  script: string,
  requestId: string,
  timeoutMs: number = RESPONSE_TIMEOUT_MS,
): Promise<AutomationResult> => {
  return new Promise((resolve) => {
    const webview = getWebViewRef();
    if (!webview) {
      resolve({ success: false, message: 'No active WebView to automate' });
      return;
    }

    const timeoutHandle = setTimeout(() => {
      pendingRequests.delete(requestId);
      resolve({ success: false, message: 'Automation timed out waiting for page response' });
    }, timeoutMs);

    pendingRequests.set(requestId, { resolve, timeoutHandle });
    webview.injectJavaScript(script);
  });
};

/**
 * Starts a persistent background watcher for the amount field — call once
 * when the WebView finishes loading. The returned promise resolves as soon
 * as the watcher starts (not when a value is actually filled), since some
 * sites only render the field after the User manually opens a bet slip,
 * well after load.
 */
export const fillAmount = (profile: SelectorProfile, stake: number): Promise<AutomationResult> => {
  const requestId = generateRequestId();
  console.log('[AUTO] fillAmount → stake:', stake, '| selectors:', profile.amountSelectors);
  const script = buildFillAmountScript(requestId, profile.amountSelectors, stake, profile.amountDisplaySelectors);
  return runScript(script, requestId).then((result) => {
    console.log('[AUTO] fillAmount result:', result.success, result.message);
    return result;
  });
};

/** Clicks the direction's button only — call on a matching signal. */
export const triggerAutomation = (profile: SelectorProfile, direction: Direction, stake = 0): Promise<AutomationResult> => {
  placeClickDispatches += 1;
  console.log(`[CLICK] Place Bet dispatch #${placeClickDispatches}`);
  const requestId = generateRequestId();
  const buttonSelectors = direction === 'up' ? profile.upButtonSelectors : profile.downButtonSelectors;
  console.log('[AUTO] triggerAutomation → direction:', direction, '| nativeTap:', profile.nativeTap ?? false);
  console.log('[AUTO] button selectors:', buttonSelectors);
  const script = buildClickButtonScript(
    requestId,
    buttonSelectors,
    profile.confirmButtonSelectors,
    profile.nativeTap ?? false,
    profile.amountSelectors,
    stake
  );
  // Longer than the default: the script now waits ~900ms after clicking to
  // observe whether the page reacted before reporting.
  return runScript(script, requestId, 8000).then((result) => {
    console.log('[AUTO] triggerAutomation result:', result.success, result.message);
    return result;
  });
};

export const handleWebViewMessage = (event: WebViewMessageEvent): void => {
  let raw: AutomationMessage | PageDebugMessage;
  try {
    raw = JSON.parse(event.nativeEvent.data);
  } catch {
    return;
  }

  // Page-debug messages (amount-matches diagnostics etc.) — log and exit.
  if (raw.source === 'cricket-page-debug') {
    const dbg = raw as PageDebugMessage;
    console.log(`[DBG-PAGE] ${dbg.kind ?? 'msg'}: ${dbg.message ?? JSON.stringify(dbg)}`);
    return;
  }

  if (raw.source !== 'cricket-signal-automation') return;
  const parsed = raw as AutomationMessage;

  console.log('[AUTO] webview message:', JSON.stringify(parsed).slice(0, 400));

  const pending = pendingRequests.get(parsed.requestId);
  if (!pending) return;

  // Native-tap flow: the JS found the button but didn't .click() it — it
  // reported the viewport center so we can fire a real MotionEvent instead.
  if (parsed.nativeTapCoords) {
    const { x: cssX, y: cssY } = parsed.nativeTapCoords;
    console.log('[AUTO] native tap coords from JS → cssX:', cssX, 'cssY:', cssY);
    measureWebView()
      .then(({ pageX, pageY }) => {
        const ratio = PixelRatio.get();
        const screenX = (pageX + cssX) * ratio;
        const screenY = (pageY + cssY) * ratio;
        console.log('[AUTO] WebView pageX:', pageX, 'pageY:', pageY, '| ratio:', ratio);
        console.log('[AUTO] dispatching native tap → screenX:', screenX, 'screenY:', screenY);
        tapAt(screenX, screenY);
        clearTimeout(pending.timeoutHandle);
        pendingRequests.delete(parsed.requestId);
        pending.resolve({ success: true, message: 'Native tap dispatched' });
      })
      .catch((err: Error) => {
        console.log('[AUTO] native tap failed:', err.message);
        clearTimeout(pending.timeoutHandle);
        pendingRequests.delete(parsed.requestId);
        pending.resolve({ success: false, message: `Native tap failed: ${err.message}` });
      });
    return;
  }

  clearTimeout(pending.timeoutHandle);
  pendingRequests.delete(parsed.requestId);
  // `data` must be forwarded: the open-bets inspector reports its findings
  // there, and dropping it would resolve every scan as an empty result.
  pending.resolve({ success: parsed.success, message: parsed.message, data: parsed.data });
};

/**
 * Phase 2, step 1: ask the page what it knows about already-placed bets.
 *
 * Read-only. Clicks nothing, cancels nothing. It exists to settle whether
 * cancellation is possible at all before any of it is built: only an UNMATCHED
 * bet can be withdrawn, and only through the site's own control.
 */
export const inspectOpenBets = (): Promise<AutomationResult> => {
  const requestId = generateRequestId();
  console.log('[AUTO] inspectOpenBets → scanning page');
  return runScript(buildInspectOpenBetsScript(requestId), requestId).then((result) => {
    const report = result.data as OpenBetsReport | undefined;
    if (!report) {
      console.log('[OPEN_BETS] no report:', result.message);
      return result;
    }
    console.log(`[OPEN_BETS] url: ${report.pageUrl}`);
    console.log(`[OPEN_BETS] status words: ${report.statusWords.map((w: OpenBetsReport['statusWords'][number]) => `${w.word}x${w.count}`).join(', ') || 'none'}`);
    console.log(`[OPEN_BETS] cancel controls: ${report.cancelControls.length}`);
    report.cancelControls.forEach((c: OpenBetsReport['cancelControls'][number]) =>
      console.log(`[OPEN_BETS]   "${c.label}" visible=${c.visible} disabled=${c.disabled} @ ${c.selector}`),
    );
    console.log(`[OPEN_BETS] bet-list candidates: ${report.candidates.length}`);
    report.candidates.slice(0, 5).forEach((c: OpenBetsReport['candidates'][number]) =>
      console.log(`[OPEN_BETS]   rows=${c.rowCount} @ ${c.selector}\n            "${c.sampleText}"`),
    );
    return result;
  });
};

/** Phase 2: structured read of already-placed bets. Read-only. */
export const readOpenBets = (): Promise<AutomationResult> => {
  const requestId = generateRequestId();
  return runScript(buildReadOpenBetsScript(requestId), requestId).then((result) => {
    const read = result.data as OpenBetsRead | undefined;
    console.log(`[OPEN_BETS] ${result.message}`);
    read?.bets.forEach((b) =>
      console.log(
        `[OPEN_BETS]   "${b.selection}" odds=${b.odds ?? '?'} stake=${b.stake ?? '?'} ` +
          `matched=${b.matched === null ? 'UNKNOWN' : b.matched} cancel=${b.cancelSelector ? 'yes' : 'no'}`,
      ),
    );
    return result;
  });
};

/**
 * Phase 2: click a specific cancel control and verify the row disappeared.
 *
 * The cancel timeout is longer than RESPONSE_TIMEOUT_MS would allow, because
 * the script deliberately waits ~1.5s after clicking before re-counting rows —
 * judging immediately would read the pre-render DOM and call every cancel a
 * failure.
 */
export const cancelBet = (cancelSelector: string): Promise<AutomationResult> => {
  const requestId = generateRequestId();
  console.log('[OPEN_BETS] cancel →', cancelSelector);
  return runScript(buildCancelBetScript(requestId, cancelSelector), requestId, 8000).then((result) => {
    const data = result.data as CancelResult | undefined;
    console.log(`[OPEN_BETS] cancel result: ${result.message} (${data?.message ?? 'no detail'})`);
    return result;
  });
};

/**
 * Read the bet slip before clicking Place Bet.
 *
 * Fingerprints the attempt by what it is actually betting on. Stake alone is
 * not enough to find the bet again afterwards: a user who always stakes the
 * same amount produces a list of identical-looking bets, and reconciliation
 * then has to refuse to act rather than risk touching the wrong one.
 */
export const readBetSlip = (): Promise<AutomationResult> => {
  const requestId = generateRequestId();
  return runScript(buildReadBetSlipScript(requestId), requestId, 2500).then((result) => {
    const slip = result.data as BetSlipRead | undefined;
    console.log(`[SLIP] ${result.message}` + (slip ? ` → "${slip.selection}" @ ${slip.odds ?? '?'}` : ''));
    return result;
  });
};

/**
 * Which market the open slip belongs to. Read-only.
 *
 * Returns null for the type whenever it cannot be established. Callers must
 * not substitute a default: this guard is only specified for Match Odds, and
 * acting on a guess would apply it to a market it was never tested against.
 */
export const detectMarketType = (): Promise<AutomationResult> => {
  const requestId = generateRequestId();
  return runScript(buildDetectMarketTypeScript(requestId), requestId, 2500).then((result) => {
    const m = result.data as MarketTypeRead | undefined;
    console.log(`[MARKET] ${result.message}` + (m ? ` (confidence=${m.confidence}, depth=${m.depth})` : ''));
    return result;
  });
};

/**
 * Install the BACK/LAY tap listener. Call once per page load.
 *
 * The slip states no side, so this is the only point at which it can be
 * learned. Installing per load is also what makes the capture self-expiring:
 * navigation or reload takes the page's state with it.
 */
export const installSideCapture = (): Promise<AutomationResult> => {
  const requestId = generateRequestId();
  return runScript(buildSideCaptureScript(requestId), requestId, 2500).then((result) => {
    console.log(`[SIDE] ${result.message}`);
    return result;
  });
};
