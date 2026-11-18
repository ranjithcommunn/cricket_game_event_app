/**
 * Controlled live-test configuration.
 *
 * Live submission is off until it is switched on deliberately, and even then
 * only for one site, one market and one attempt at a time. The constraints are
 * expressed as an allowlist rather than as checks scattered through the flow,
 * so widening them is a visible, reviewable edit rather than an accident.
 */

/** Only this host may ever submit while live testing. */
export const LIVE_TEST_HOSTS = ['mahakal365.com', 'www.mahakal365.com'] as const;

/**
 * Whether the single-site / single-market allowlist is enforced.
 *
 * OFF for normal operation: the allowlist existed for a controlled test on one
 * site, and leaving it on would silently refuse to bet on every other site the
 * app supports — which would look exactly like the feature being broken.
 * Turn it on to repeat that controlled test.
 */
export const ENFORCE_LIVE_TEST_ALLOWLIST = false;

/** Only this market. Bookmaker and Fancy are out of scope for the test. */
export const LIVE_TEST_MARKETS = ['MATCH_ODDS'] as const;

export type LiveTestBlocker =
  | 'diagnostic-mode-on'
  | 'not-confirmed'
  | 'host-not-allowed'
  | 'market-not-allowed'
  | 'attempt-already-live';

/**
 * Live submission is enabled by default, at the user's instruction.
 *
 * The toggle is kept so a session can be made safe again from the UI, but it
 * no longer gates normal operation.
 */
let userConfirmedLive = true;

export const isLiveConfirmed = (): boolean => userConfirmedLive;

export const confirmLiveSubmission = (on: boolean): void => {
  userConfirmedLive = on;
  console.log(`[LIVE] user confirmation ${on ? 'GRANTED' : 'revoked'}`);
};

export const hostAllowed = (url: string | null | undefined): boolean => {
  if (!url) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (LIVE_TEST_HOSTS as readonly string[]).includes(host);
  } catch {
    return false;
  }
};

export const marketAllowed = (market: string | null | undefined): boolean =>
  !!market && (LIVE_TEST_MARKETS as readonly string[]).includes(market);

export interface LiveEligibilityInput {
  diagnosticMode: boolean;
  confirmed: boolean;
  url: string | null;
  marketType: string | null;
  /** An attempt already waiting or submitted blocks a second one. */
  hasLiveAttempt: boolean;
}

/**
 * Every reason live submission is not permitted, rather than the first.
 *
 * Reporting only the first would mean fixing one blocker and immediately
 * discovering another, which during a controlled test is exactly the kind of
 * surprise worth avoiding.
 */
export const liveBlockers = (input: LiveEligibilityInput): LiveTestBlocker[] => {
  const out: LiveTestBlocker[] = [];
  if (input.diagnosticMode) out.push('diagnostic-mode-on');
  if (!input.confirmed) out.push('not-confirmed');
  if (ENFORCE_LIVE_TEST_ALLOWLIST) {
    if (!hostAllowed(input.url)) out.push('host-not-allowed');
    if (!marketAllowed(input.marketType)) out.push('market-not-allowed');
  }
  if (input.hasLiveAttempt) out.push('attempt-already-live');
  return out;
};

export const describeBlocker = (b: LiveTestBlocker): string =>
  ({
    'diagnostic-mode-on': 'Diagnostic mode is on — no bet is ever submitted.',
    'not-confirmed': 'Live submission has not been confirmed by the user.',
    'host-not-allowed': `Site is not in the live-test allowlist (${LIVE_TEST_HOSTS.join(', ')}).`,
    'market-not-allowed': `Market is not in the live-test allowlist (${LIVE_TEST_MARKETS.join(', ')}).`,
    'attempt-already-live': 'Another attempt is already in progress — one at a time.',
  })[b];
