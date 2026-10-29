import NetInfo from '@react-native-community/netinfo';
import { store } from '../store/store';
import { abortedBeforeSubmission, submissionSent, clickEffectRecorded } from '../store/betAttemptSlice';
import { readBetSlip, detectMarketType, triggerAutomation } from '../automation/automationEngine';
import { getWebViewToken } from '../automation/webviewRefRegistry';
import { getPlaceClickCount } from '../automation/automationEngine';
import { isLiveConfirmed, liveBlockers, describeBlocker } from '../config/liveTest';
import { decideSubmission, describeAbort, type SubmissionFingerprint } from '../automation/submissionGuard';
import { logAttempt } from '../utils/attemptLog';
import { resolveCapturedSide, describeSideUnknown } from '../automation/sideCapture';
import { isDiagnosticMode } from '../config/diagnostics';
import type { SelectorProfile } from '../config/selectorProfiles';
import type { Direction } from '../types';
import type { AutomationResult, BetSlipRead, MarketTypeRead } from '../automation/types';
import type { Connectivity } from '../automation/submissionGuard';

export const SUBMISSION_WINDOW_MS = 5000;
/** How long past the window a timer may still fire before it counts as stale. */
const GRACE_MS = 1500;

/**
 * How long a submitted attempt keeps blocking new signals.
 *
 * Long enough to cover the site's own processing animation, so a second
 * signal arriving while a bet is being accepted cannot double-bet. Bounded,
 * because the state it guards is never cleared on its own: blocking on it
 * indefinitely stopped the app responding to any further signal.
 */
export const SUBMIT_SETTLE_MS = 10_000;

/**
 * Read connectivity at the moment of asking.
 *
 * NetInfo's isInternetReachable is nullable while its probe is in flight, and
 * that null is reported as 'unknown' rather than collapsed into either
 * answer — the guard fails closed on it, which is the entire point.
 */
export const currentConnectivity = async (): Promise<Connectivity> => {
  try {
    const s = await NetInfo.fetch();
    if (s.isConnected === false) return 'offline';
    if (s.isInternetReachable === null || s.isInternetReachable === undefined) return 'unknown';
    return s.isInternetReachable ? 'online' : 'offline';
  } catch {
    return 'unknown';
  }
};

/**
 * Read the slip and its market in one pass, for arming and for revalidation.
 *
 * Every field, and every reason a field is absent, is logged. A guard that
 * declines to bet is only useful if you can see WHY it declined — otherwise a
 * detector failing silently is indistinguishable from a site that is simply
 * not offering the bet.
 */
export const readFingerprint = async (
  stake: number,
  phase: 'arm' | 'revalidate',
): Promise<SubmissionFingerprint | null> => {
  const [slipRes, marketRes]: AutomationResult[] = await Promise.all([
    readBetSlip().catch(() => ({ success: false, message: 'slip read threw' }) as AutomationResult),
    detectMarketType().catch(() => ({ success: false, message: 'market detect threw' }) as AutomationResult),
  ]);

  const slip = slipRes.success ? (slipRes.data as BetSlipRead | undefined) : undefined;
  const market = marketRes.success ? (marketRes.data as MarketTypeRead | undefined) : undefined;

  // Only a high-confidence reading counts. The detector has been verified
  // against one site's DOM and the app targets many skins, so a low-confidence
  // answer is treated as no answer.
  const accepted = market && market.confidence === 'high' ? market.marketType : null;

  const why = !marketRes.success
    ? `detect failed: ${marketRes.message}`
    : !market
      ? 'no data returned'
      : !market.marketType
        ? 'no single market heading found in 12 ancestors'
        : market.confidence !== 'high'
          ? `confidence=${market.confidence} (heading ${market.depth} levels up) — treated as unknown`
          : 'ok';

  logAttempt(
    `[${phase}] market=${accepted ?? 'UNKNOWN'} confidence=${market?.confidence ?? 'none'} ` +
      `heading="${market?.heading ?? ''}" depth=${market?.depth ?? '-'} reason=${why}`,
  );
  // The slip's own wording first, then the recorded tap. The tap is only
  // accepted for a slip it demonstrably produced.
  const resolved = slip?.side
    ? { side: slip.side, via: 'slip-text' as const }
    : resolveCapturedSide(slip?.sideCapture, { selection: slip?.selection ?? null, odds: slip?.odds ?? null }, Date.now());
  // Narrow on the discriminating field rather than casting: the two arms
  // carry different payloads and a cast would hide a future mismatch.
  const side = resolved.side;
  const sideVia = resolved.side !== null ? resolved.via : describeSideUnknown(resolved.reason);

  logAttempt(
    `[${phase}] side=${side ?? 'UNKNOWN'} via=${sideVia} ` +
      `capture={side=${slip?.sideCapture?.side ?? '-'} sel="${slip?.sideCapture?.selection ?? ''}" ` +
      `odds=${slip?.sideCapture?.odds ?? '-'} via=${slip?.sideCapture?.via ?? '-'}}` +
      // The DOM the side was derived from. Without this a wrong side is
      // indistinguishable from a right one in the log.
      (slip?.sideCapture?.debug
        ? ` dom={tapped="${slip.sideCapture.debug.tapped}" matchedOn="${slip.sideCapture.debug.matchedOn}" ` +
          `chain=${slip.sideCapture.debug.chain}}`
        : ''),
  );

  logAttempt(
    `[${phase}] selection="${slip?.selection ?? ''}" side=${side ?? 'UNKNOWN'} ` +
      `odds=${slip?.odds ?? 'null'} stake=${stake} slipStake=${slip?.stakeOnSlip ?? 'null'} ` +
      `priceLive=${slip?.priceLive === null ? 'unknown' : slip?.priceLive} marketNow=${slip?.marketPrices || '-'}` +
      (slipRes.success ? '' : ` slipError="${slipRes.message}"`),
  );

  if (!slip) return null;
  return {
    selection: slip.selection || null,
    odds: slip.odds,
    stake,
    marketType: accepted,
    side,
    priceLive: slip.priceLive,
  };
};

/**
 * Arm an attempt and submit it only if every check still holds when the
 * window elapses.
 *
 * Returns the timer handle so the caller can clear it on unmount; clearing is
 * belt-and-braces, since the decision itself refuses a stale or superseded
 * attempt regardless of whether its timer was cancelled.
 */
export const scheduleSubmission = (args: {
  attemptId: string;
  profile: SelectorProfile;
  direction: Direction;
  stake: number;
  armed: SubmissionFingerprint;
  webViewTokenAtArm: number;
  armedAt: number;
  /** URL at arm time, checked against the live-test allowlist. */
  pageUrl?: string | null;
  windowMs?: number;
  onSubmitted?: () => void;
}): ReturnType<typeof setTimeout> => {
  const windowMs = args.windowMs ?? SUBMISSION_WINDOW_MS;

  return setTimeout(async () => {
    const live = store.getState().betAttempt.current;
    const connectivity = await currentConnectivity();
    // Re-read AFTER the connectivity check: if we are offline the read will
    // fail anyway, and the decision below treats that as reason to abort.
    const current = await readFingerprint(args.stake, 'revalidate').catch(() => null);

    const outcome = decideSubmission({
      attemptId: args.attemptId,
      liveAttemptId: live?.id ?? null,
      liveStatus: live?.status ?? null,
      connectivity,
      webViewTokenAtArm: args.webViewTokenAtArm,
      webViewTokenNow: getWebViewToken(),
      armed: args.armed,
      current,
      elapsedMs: Date.now() - args.armedAt,
      windowMs,
      graceMs: GRACE_MS,
      diagnosticMode: isDiagnosticMode(),
    });

    // The full comparison, so a refusal can be read off the log directly.
    logAttempt(
      `[decide] armed{sel="${args.armed.selection ?? ''}" side=${args.armed.side ?? '?'} ` +
        `odds=${args.armed.odds ?? 'null'} stake=${args.armed.stake} mkt=${args.armed.marketType ?? '?'}} ` +
        `now{sel="${current?.selection ?? ''}" side=${current?.side ?? '?'} ` +
        `odds=${current?.odds ?? 'null'} stake=${current?.stake ?? 'null'} mkt=${current?.marketType ?? '?'}} ` +
        `net=${connectivity} wv=${args.webViewTokenAtArm}->${getWebViewToken()} ` +
        `elapsed=${Date.now() - args.armedAt}ms → ${outcome.decision}` +
        (outcome.decision === 'abort' ? `(${outcome.reason})` : ''),
    );

    if (outcome.decision === 'abort') {
      // Record the dispatch count alongside the abort, so "aborted" and "no
      // click was sent" are separately evidenced rather than assumed together.
      logAttempt(
        `attempt=${args.attemptId} ABORTED_BEFORE_SUBMISSION (${outcome.reason}) ` +
          `clicksDispatched=${getPlaceClickCount()} (unchanged = no click sent)`,
      );
      store.dispatch(abortedBeforeSubmission({ id: args.attemptId, reason: outcome.reason }));
      return;
    }

    // Final allowlist check, immediately before the click and separate from
    // the guard: the guard answers "is this the same bet?", this answers
    // "is this bet permitted at all right now?".
    const blockers = liveBlockers({
      diagnosticMode: isDiagnosticMode(),
      confirmed: isLiveConfirmed(),
      url: args.pageUrl ?? null,
      marketType: current?.marketType ?? null,
      hasLiveAttempt: false,
    });
    if (blockers.length) {
      logAttempt(
        `attempt=${args.attemptId} NOT SUBMITTED — ${blockers.map(describeBlocker).join(' ')} ` +
          `clicksDispatched=${getPlaceClickCount()}`,
      );
      store.dispatch(abortedBeforeSubmission({ id: args.attemptId, reason: blockers[0]! }));
      return;
    }

    // Mark submitted BEFORE the click. If the click throws or the app dies
    // mid-call we must not be left claiming nothing was sent.
    store.dispatch(submissionSent({ id: args.attemptId }));
    logAttempt(`attempt=${args.attemptId} SUBMITTED_OUTCOME_UNKNOWN`);
    try {
      const result = await triggerAutomation(args.profile, args.direction, args.stake);
      logAttempt(`PLACE_CLICK_SENT clicksDispatched=${getPlaceClickCount()} (${result.success ? 'ok' : result.message})`);
      // The page's reaction, recorded separately from the fact of dispatch.
      store.dispatch(
        clickEffectRecorded({
          id: args.attemptId,
          effect: result.success ? 'accepted' : 'no-visible-effect',
        }),
      );
    } catch (e) {
      logAttempt(`click threw: ${String(e)}`);
    }
    args.onSubmitted?.();
  }, windowMs);
};

export { describeAbort };
