import { WebViewMessageEvent } from 'react-native-webview';
import { SelectorProfile } from '../config/selectorProfiles';
import { Direction } from '../types';
import { buildInjectionScript } from './buildInjectionScript';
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

export const triggerAutomation = (
  profile: SelectorProfile,
  stake: number,
  direction: Direction
): Promise<AutomationResult> => {
  return new Promise((resolve) => {
    const webview = getWebViewRef();
    if (!webview) {
      resolve({ success: false, message: 'No active WebView to automate' });
      return;
    }

    const requestId = generateRequestId();

    const timeoutHandle = setTimeout(() => {
      pendingRequests.delete(requestId);
      resolve({ success: false, message: 'Automation timed out waiting for page response' });
    }, RESPONSE_TIMEOUT_MS);

    pendingRequests.set(requestId, { resolve, timeoutHandle });

    const script = buildInjectionScript(requestId, profile, stake, direction);
    webview.injectJavaScript(script);
  });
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
