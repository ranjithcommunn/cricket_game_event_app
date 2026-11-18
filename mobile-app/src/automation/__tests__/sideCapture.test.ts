import { resolveCapturedSide, CAPTURE_MAX_AGE_MS, type SideCapture } from '../sideCapture';

const NOW = 1_700_000_000_000;

const cap = (over: Partial<SideCapture> = {}): SideCapture => ({
  side: 'BACK',
  via: 'data-odd-type',
  selection: 'West Indies',
  odds: 3.65,
  at: NOW - 1000,
  ...over,
});

const slip = (over: Partial<{ selection: string | null; odds: number | null }> = {}) => ({
  selection: 'West Indies',
  odds: 3.65,
  ...over,
});

describe('BACK/LAY capture resolution', () => {
  it('resolves BACK from a matching capture', () => {
    expect(resolveCapturedSide(cap({ side: 'BACK' }), slip(), NOW))
      .toEqual({ side: 'BACK', via: 'data-odd-type' });
  });

  it('resolves LAY from a matching capture', () => {
    expect(resolveCapturedSide(cap({ side: 'LAY', odds: 3.7 }), slip({ odds: 3.7 }), NOW))
      .toEqual({ side: 'LAY', via: 'data-odd-type' });
  });

  // Switching sides on the same runner changes the price, which is what makes
  // the stale BACK capture fail against the new LAY slip.
  it('does not reuse a BACK capture after the user switches to LAY', () => {
    const backCapture = cap({ side: 'BACK', odds: 3.65 });
    const laySlip = slip({ odds: 3.7 });
    expect(resolveCapturedSide(backCapture, laySlip, NOW))
      .toEqual({ side: null, reason: 'odds-mismatch' });
  });

  it('uses the newer capture once the user taps the other side', () => {
    const layCapture = cap({ side: 'LAY', odds: 3.7, at: NOW - 10 });
    expect(resolveCapturedSide(layCapture, slip({ odds: 3.7 }), NOW))
      .toEqual({ side: 'LAY', via: 'data-odd-type' });
  });

  it('rejects a capture for a different selection', () => {
    expect(resolveCapturedSide(cap({ selection: 'Bangladesh' }), slip(), NOW))
      .toEqual({ side: null, reason: 'selection-mismatch' });
  });

  it('rejects a capture that is too old to belong to this slip', () => {
    expect(resolveCapturedSide(cap({ at: NOW - CAPTURE_MAX_AGE_MS - 1 }), slip(), NOW))
      .toEqual({ side: null, reason: 'capture-stale' });
  });

  it('accepts one right on the age boundary', () => {
    expect(resolveCapturedSide(cap({ at: NOW - CAPTURE_MAX_AGE_MS }), slip(), NOW).side).toBe('BACK');
  });

  it('returns unknown when nothing was captured — e.g. after a reload', () => {
    expect(resolveCapturedSide(null, slip(), NOW)).toEqual({ side: null, reason: 'no-capture' });
    expect(resolveCapturedSide(undefined, slip(), NOW)).toEqual({ side: null, reason: 'no-capture' });
  });

  it('returns unknown when either price is unreadable, rather than assuming a match', () => {
    expect(resolveCapturedSide(cap({ odds: null }), slip(), NOW))
      .toEqual({ side: null, reason: 'odds-mismatch' });
    expect(resolveCapturedSide(cap(), slip({ odds: null }), NOW))
      .toEqual({ side: null, reason: 'odds-mismatch' });
  });

  it('returns unknown when the slip has no selection', () => {
    expect(resolveCapturedSide(cap(), slip({ selection: null }), NOW))
      .toEqual({ side: null, reason: 'slip-incomplete' });
  });

  it('returns unknown for a capture missing its side', () => {
    expect(resolveCapturedSide(cap({ side: '' }), slip(), NOW))
      .toEqual({ side: null, reason: 'capture-incomplete' });
  });

  // The cell says "West Indies"; the slip says "Bangladesh v West Indies
  // West Indies". Equality would reject every genuine match.
  it('matches when the slip words the selection more fully than the cell', () => {
    expect(resolveCapturedSide(cap({ selection: 'West Indies' }), slip({ selection: 'Bangladesh v West Indies West Indies' }), NOW).side)
      .toBe('BACK');
  });

  it('is not fooled by a price that differs in the last decimal', () => {
    expect(resolveCapturedSide(cap({ odds: 3.65 }), slip({ odds: 3.66 }), NOW))
      .toEqual({ side: null, reason: 'odds-mismatch' });
  });
});

/**
 * The first device run captured "1868K" — the volume printed beside the price —
 * as the selection. A capture like that can never match a slip, so it must be
 * rejected as unusable rather than merely failing to match.
 */
describe('implausible captured selections', () => {
  const slipWI = { selection: 'West Indies', odds: 3.65 };

  it.each(['1868K', '166K', '9K', '1.67', '-62.00', '+100', '2.4M'])(
    'rejects %s as a selection',
    (bad) => {
      expect(resolveCapturedSide(cap({ selection: bad, odds: 3.65 }), slipWI, NOW))
        .toEqual({ side: null, reason: 'selection-implausible' });
    },
  );

  it.each(['Back', 'Lay', 'Odds', 'Stake'])('rejects the column heading %s', (bad) => {
    expect(resolveCapturedSide(cap({ selection: bad, odds: 3.65 }), slipWI, NOW))
      .toEqual({ side: null, reason: 'selection-implausible' });
  });

  it.each(['West Indies', 'Bangladesh', 'The Draw'])('accepts the runner name %s', (good) => {
    expect(resolveCapturedSide(cap({ selection: good, odds: 3.65 }), { selection: good, odds: 3.65 }, NOW).side)
      .toBe('BACK');
  });
});
