import { liveBlockers, hostAllowed, marketAllowed, type LiveEligibilityInput } from '../../config/liveTest';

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

  it('blocks any host outside the allowlist', () => {
    expect(liveBlockers(ok({ url: 'https://lotusbook9.art/x' }))).toContain('host-not-allowed');
    expect(liveBlockers(ok({ url: null }))).toContain('host-not-allowed');
  });

  it('is not fooled by a lookalike host', () => {
    expect(hostAllowed('https://mahakal365.com.evil.test/x')).toBe(false);
    expect(hostAllowed('https://notmahakal365.com/x')).toBe(false);
    expect(hostAllowed('https://www.mahakal365.com/x')).toBe(true);
  });

  it('blocks markets other than Match Odds', () => {
    expect(liveBlockers(ok({ marketType: 'BOOKMAKER' }))).toContain('market-not-allowed');
    expect(liveBlockers(ok({ marketType: 'FANCY' }))).toContain('market-not-allowed');
    expect(liveBlockers(ok({ marketType: null }))).toContain('market-not-allowed');
    expect(marketAllowed('MATCH_ODDS')).toBe(true);
  });

  it('allows only one attempt at a time', () => {
    expect(liveBlockers(ok({ hasLiveAttempt: true }))).toContain('attempt-already-live');
  });

  it('reports every blocker, not just the first', () => {
    const all = liveBlockers({
      diagnosticMode: true, confirmed: false, url: null, marketType: null, hasLiveAttempt: true,
    });
    expect(all).toHaveLength(5);
  });
});
