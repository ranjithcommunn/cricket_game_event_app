import { decideSubmission, type FinalCheckInput, type SubmissionFingerprint } from '../submissionGuard';

const fp = (over: Partial<SubmissionFingerprint> = {}): SubmissionFingerprint => ({
  selection: 'The Draw',
  odds: 5.6,
  stake: 100,
  marketType: 'MATCH_ODDS',
  ...over,
});

/** A case that would submit, so each test changes exactly one thing. */
const base = (over: Partial<FinalCheckInput> = {}): FinalCheckInput => ({
  attemptId: 'att_1',
  liveAttemptId: 'att_1',
  liveStatus: 'WAITING_TO_SUBMIT',
  connectivity: 'online',
  webViewTokenAtArm: 7,
  webViewTokenNow: 7,
  armed: fp(),
  current: fp(),
  elapsedMs: 5000,
  windowMs: 5000,
  graceMs: 1500,
  ...over,
});

describe('pre-submission guard', () => {
  it('baseline: every check satisfied → submit', () => {
    expect(decideSubmission(base())).toEqual({ decision: 'submit' });
  });

  // 1. Offline before timer expires → no click.
  it('aborts when the device is offline', () => {
    expect(decideSubmission(base({ connectivity: 'offline' })))
      .toEqual({ decision: 'abort', reason: 'offline-during-window' });
  });

  // 2. Online throughout → exactly one authorized click.
  it('authorises exactly once; a second evaluation of the same attempt is refused', () => {
    expect(decideSubmission(base()).decision).toBe('submit');
    // After submitting, the store no longer reports WAITING_TO_SUBMIT, so a
    // duplicate timer for the same attempt cannot produce a second click.
    expect(decideSubmission(base({ liveStatus: 'SUBMITTED_OUTCOME_UNKNOWN' })))
      .toEqual({ decision: 'abort', reason: 'attempt-not-waiting' });
  });

  // 3. Offline at the boundary → fail closed if connectivity is unconfirmed.
  it('fails closed when connectivity cannot be confirmed', () => {
    expect(decideSubmission(base({ connectivity: 'unknown' })))
      .toEqual({ decision: 'abort', reason: 'connectivity-unknown' });
  });

  // 4. Reconnection after abort → no replay.
  it('refuses an attempt that is no longer waiting (aborted earlier)', () => {
    expect(decideSubmission(base({ liveStatus: 'ABORTED_BEFORE_SUBMISSION' })))
      .toEqual({ decision: 'abort', reason: 'attempt-not-waiting' });
  });

  // 5. Duplicate admin signal → no duplicate click.
  it('refuses a timer whose attempt has been superseded', () => {
    expect(decideSubmission(base({ liveAttemptId: 'att_2' })))
      .toEqual({ decision: 'abort', reason: 'attempt-superseded' });
  });

  it('refuses when there is no live attempt at all', () => {
    expect(decideSubmission(base({ liveAttemptId: null, liveStatus: null })))
      .toEqual({ decision: 'abort', reason: 'attempt-superseded' });
  });

  // 6. WebView reload during countdown → no stale click.
  it('refuses when the WebView reloaded during the window', () => {
    expect(decideSubmission(base({ webViewTokenNow: 8 })))
      .toEqual({ decision: 'abort', reason: 'webview-changed' });
  });

  it('refuses a timer that fired long after its window (remount / suspend)', () => {
    expect(decideSubmission(base({ elapsedMs: 5000 + 1500 + 1 })))
      .toEqual({ decision: 'abort', reason: 'window-expired' });
  });

  it('still allows a timer that fired slightly late, within grace', () => {
    expect(decideSubmission(base({ elapsedMs: 5000 + 1499 }))).toEqual({ decision: 'submit' });
  });

  // 7. Selection or odds change → skip.
  it('refuses when the selection changed', () => {
    expect(decideSubmission(base({ current: fp({ selection: 'Bangladesh' }) })))
      .toEqual({ decision: 'abort', reason: 'selection-changed' });
  });

  it('refuses when the odds moved beyond tolerance', () => {
    expect(decideSubmission(base({ current: fp({ odds: 6.2 }) })))
      .toEqual({ decision: 'abort', reason: 'odds-changed' });
  });

  it('tolerates a one-tick odds drift', () => {
    expect(decideSubmission(base({ current: fp({ odds: 5.65 }) }))).toEqual({ decision: 'submit' });
  });

  it('refuses when the price became unreadable, rather than treating it as unchanged', () => {
    expect(decideSubmission(base({ current: fp({ odds: null }) })))
      .toEqual({ decision: 'abort', reason: 'odds-changed' });
  });

  it('refuses when the stake changed', () => {
    expect(decideSubmission(base({ current: fp({ stake: 500 }) })))
      .toEqual({ decision: 'abort', reason: 'stake-changed' });
  });

  it('refuses when the slip cannot be re-read', () => {
    expect(decideSubmission(base({ current: null })))
      .toEqual({ decision: 'abort', reason: 'slip-unreadable' });
  });

  // Market type must be known and stable.
  it('refuses when the market type was never identified', () => {
    expect(decideSubmission(base({ armed: fp({ marketType: null }), current: fp({ marketType: null }) })))
      .toEqual({ decision: 'abort', reason: 'market-type-unknown' });
  });

  it('refuses when the market type changed', () => {
    expect(decideSubmission(base({ current: fp({ marketType: 'BOOKMAKER' }) })))
      .toEqual({ decision: 'abort', reason: 'market-type-unknown' });
  });

  it('ignores case and punctuation when comparing selections', () => {
    expect(decideSubmission(base({ current: fp({ selection: 'the  draw' }) }))).toEqual({ decision: 'submit' });
  });

  // No input combination may produce a submit by default.
  it('never submits when more than one check fails', () => {
    const r = decideSubmission(base({ connectivity: 'offline', current: null, webViewTokenNow: 99 }));
    expect(r.decision).toBe('abort');
  });
});
