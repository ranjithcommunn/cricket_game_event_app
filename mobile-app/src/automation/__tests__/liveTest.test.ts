import {
  liveBlockers,
  hostAllowed,
  marketAllowed,
  ENFORCE_LIVE_TEST_ALLOWLIST,
  type LiveEligibilityInput,
} from '../../config/liveTest';

const ok = (over: Partial<LiveEligibilityInput> = {}): LiveEligibilityInput => ({
  diagnosticMode: false,
  confirmed: true,
  url: 'https://www.mahakal365.com/exchange_sports/cricket/x',
  marketType: 'MATCH_ODDS',
  hasLiveAttempt: false,
  ...over,
});

describe('live-test eligibility', () => {
  it('permits only the fully configured case', () => {
    expect(liveBlockers(ok())).toEqual([]);
  });

  it('blocks while diagnostic mode is on', () => {
    expect(liveBlockers(ok({ diagnosticMode: true }))).toContain('diagnostic-mode-on');
  });

  it('blocks until the user has explicitly confirmed', () => {
    expect(liveBlockers(ok({ confirmed: false }))).toContain('not-confirmed');
  });

  // The allowlist is off for normal operation, so these assert whichever
  // behaviour is configured rather than a fixed expectation — otherwise the
  // test would pass while the app refused to bet on every other site.
  it('applies the host allowlist only when it is enforced', () => {
    const blocked = liveBlockers(ok({ url: 'https://lotusbook9.art/x' }));
    expect(blocked.includes('host-not-allowed')).toBe(ENFORCE_LIVE_TEST_ALLOWLIST);
  });

  it('is not fooled by a lookalike host', () => {
    expect(hostAllowed('https://mahakal365.com.evil.test/x')).toBe(false);
    expect(hostAllowed('https://notmahakal365.com/x')).toBe(false);
    expect(hostAllowed('https://www.mahakal365.com/x')).toBe(true);
  });

  it('applies the market allowlist only when it is enforced', () => {
    expect(liveBlockers(ok({ marketType: 'BOOKMAKER' })).includes('market-not-allowed'))
      .toBe(ENFORCE_LIVE_TEST_ALLOWLIST);
    expect(marketAllowed('MATCH_ODDS')).toBe(true);
    expect(marketAllowed('BOOKMAKER')).toBe(false);
  });

  it('allows only one attempt at a time', () => {
    expect(liveBlockers(ok({ hasLiveAttempt: true }))).toContain('attempt-already-live');
  });

  it('reports every blocker, not just the first', () => {
    const all = liveBlockers({
      diagnosticMode: true, confirmed: false, url: null, marketType: null, hasLiveAttempt: true,
    });
    expect(all).toEqual(
      expect.arrayContaining(['diagnostic-mode-on', 'not-confirmed', 'attempt-already-live']),
    );
    expect(all.length).toBe(ENFORCE_LIVE_TEST_ALLOWLIST ? 5 : 3);
  });

  it('permits submission out of the box, so the app bets without extra arming', () => {
    expect(liveBlockers({
      diagnosticMode: false, confirmed: true, url: 'https://anything.example/x',
      marketType: 'BOOKMAKER', hasLiveAttempt: false,
    })).toEqual([]);
  });
});
