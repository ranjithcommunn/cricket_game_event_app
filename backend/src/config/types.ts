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

export const isTypeKey = (value: string): value is TypeKey =>
  (TYPE_KEYS as readonly string[]).includes(value);
