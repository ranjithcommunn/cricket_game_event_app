import { WebViewMessageEvent } from 'react-native-webview';
import { SelectorProfile } from '../config/selectorProfiles';
import { Direction } from '../types';
import { buildFillAmountScript, buildClickButtonScript } from './buildInjectionScript';
import { getWebViewRef } from './webviewRefRegistry';
import { AutomationMessage, AutomationResult } from './types';

const RESPONSE_TIMEOUT_MS = 5000;

interface PendingRequest {
  resolve: (result: AutomationResult) => void;
  timeoutHandle: ReturnType<typeof setTimeout>;
}

const pendingRequests = new Map<string, PendingRequest>();

let requestCounter = 0;
const generateRequestId = (): string => `req_${Date.now()}_${requestCounter++}`;

const runScript = (script: string, requestId: string): Promise<AutomationResult> => {
  return new Promise((resolve) => {
    const webview = getWebViewRef();
    if (!webview) {
      resolve({ success: false, message: 'No active WebView to automate' });
      return;
    }

    const timeoutHandle = setTimeout(() => {
      pendingRequests.delete(requestId);
      resolve({ success: false, message: 'Automation timed out waiting for page response' });
    }, RESPONSE_TIMEOUT_MS);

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
  const script = buildFillAmountScript(requestId, profile.amountSelectors, stake, profile.amountDisplaySelectors);
  return runScript(script, requestId);
};

/** Clicks the direction's button only — call on a matching signal. */
export const triggerAutomation = (profile: SelectorProfile, direction: Direction): Promise<AutomationResult> => {
  const requestId = generateRequestId();
  const buttonSelectors = direction === 'up' ? profile.upButtonSelectors : profile.downButtonSelectors;
  const script = buildClickButtonScript(requestId, buttonSelectors, profile.confirmButtonSelectors);
  return runScript(script, requestId);
};

export const handleWebViewMessage = (event: WebViewMessageEvent): void => {
  let parsed: AutomationMessage;
  try {
    parsed = JSON.parse(event.nativeEvent.data);
  } catch {
    return;
  }

  if (parsed.source !== 'cricket-signal-automation') return;

  const pending = pendingRequests.get(parsed.requestId);
  if (!pending) return;

  clearTimeout(pending.timeoutHandle);
  pendingRequests.delete(parsed.requestId);
  pending.resolve({ success: parsed.success, message: parsed.message });
};
