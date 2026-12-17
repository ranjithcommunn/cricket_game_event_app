// Canonical list of supported site Types — shared by the settings (selectorKeys)
// and saved-urls modules so both validate against the same set.
export const TYPE_KEYS = [
  'allPanel',
  'skyPanel',
  'world777',
  'newWorld',
  'noh555',
  'lordsExchange',
  'radheExchange',
  'tenExchange',
  'lotus',
  'lotusDollar',
  'iceExchange',
  'iceExchange2',
  'betexch',
  'bsf111',
  'tigerbet24',
  'jeetoyaaro',
  'sunexch',
  'playsta',
  'lemonbets',
  'hublibook',
  'parker789',
] as const;

export type TypeKey = (typeof TYPE_KEYS)[number];

/*
 * Selector key each Type uses when the user has not chosen one.
 *
 * KEEP IN STEP with DEFAULT_SELECTOR_KEYS in
 * mobile-app/src/config/types.ts. The two packages share no module, so this
 * is a deliberate duplicate rather than an import; if you change one, change
 * the other. The app falls back to its copy at signal time, and
 * migrate-seed-selector-keys.ts writes this one into stored settings so that
 * users still on an older build are covered too.
 *
 * Only confirmed mappings belong here. A wrong default is worse than none:
 * no key is a safe skip, a wrong key drives real selectors at a page they do
 * not fit. allPanel is absent on purpose - 'gameball' or 'gameballAntiBot'
 * depends on whether that user's sites check event.isTrusted.
 */
export const DEFAULT_SELECTOR_KEYS: Partial<Record<TypeKey, string>> = {
  sunexch: 'sunexch',
  playsta: 'playsta',
  parker789: 'parker789',
  tenExchange: 'tenexch',
  lemonbets: 'gameball',
  hublibook: 'gameball',
  betexch: 'betexch',
  bsf111: 'bsf111',
  tigerbet24: 'gameball',
  jeetoyaaro: 'gameball',
};

export const isTypeKey = (value: string): value is TypeKey =>
  (TYPE_KEYS as readonly string[]).includes(value);
