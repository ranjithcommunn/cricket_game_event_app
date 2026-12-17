export const TYPE_KEYS = [
  'allPanel',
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

export interface TypeTile {
  key: TypeKey;
  label: string;
  color: string;
  visible: boolean;
}

// Matches the Home-tab tile grid from the reference screenshots.
// visible: false -> hidden in Home and Settings until explicitly re-enabled.
//
// Every tile now carries its own real key. LemonBets, HubliBook and
// Parker789 spent Nov-Dec 2026 riding the spare 'lotus', 'iceExchange' and
// 'radheExchange' keys, because the production server was unverified after
// the malware and a new key would have been rejected with a 400. The server
// was redeployed on 2026-12-17 and migrate-type-keys.ts moved the stored
// data across.
//
// The three old keys are still in TYPE_KEYS on purpose: app builds already
// on devices keep sending them, so removing them would 400 those clients.
// They have no tile and nothing writes them any more. Drop them only once
// no old build is in use.
// Selector key each Type uses, so a user never has to know or type one. The
// Settings field still wins where it is set; this only fills the gap, which
// is what users were actually hitting - a Type left blank silently skips
// every bet with `no selector key for type "..." - skipping`.
//
// Only mappings that have been confirmed in practice appear here. A wrong
// default is worse than none: no key is a safe skip, whereas a wrong key
// drives real selectors at a page they do not fit.
//
//   built and tested here  sunexch, playsta, parker789
//   verified on device 2026-11-26  tenExchange, lemonbets, hublibook
//   read from a user's own Settings  betexch, bsf111, tigerbet24, jeetoyaaro
//
// Deliberately absent:
//   allPanel       'gameball' or 'gameballAntiBot' depending on whether the
//                  user's sites check event.isTrusted - genuinely per-user
//   lordsExchange  gameBallLordsExch looks right by name but is unverified
//   hidden tiles   nothing renders them, so nothing would read the default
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

export const TYPE_TILES: TypeTile[] = [
  { key: 'allPanel',      label: 'All Panel',  color: '#2ec4b6', visible: true  },
  { key: 'lordsExchange', label: 'Lords Exch', color: '#e8457c', visible: true  },
  { key: 'world777',      label: 'World 777',  color: '#9b5de5', visible: false },
  { key: 'newWorld',      label: 'New World',  color: '#f3a712', visible: false },
  { key: 'noh555',        label: 'NOH 555',    color: '#5e60ce', visible: false },
  { key: 'parker789',     label: 'Parker789',  color: '#3f37c9', visible: true  }, // parker789.com
  { key: 'tenExchange',   label: 'Ten Exch',   color: '#a8e063', visible: true  }, // tenexch.com
  { key: 'lemonbets',     label: 'LemonBets',  color: '#c79a00', visible: true  }, // lemonbets.co
  { key: 'lotusDollar',   label: 'Lotus $',    color: '#48cae4', visible: false },
  { key: 'hublibook',     label: 'HubliBook',  color: '#2a6fdb', visible: true  }, // hublibook.app
  { key: 'iceExchange2',  label: 'Ice Exch 2', color: '#f4a6c0', visible: false },
  { key: 'betexch',       label: 'BetExch',    color: '#43aa8b', visible: true  },
  { key: 'bsf111',        label: 'BSF111',     color: '#e76f51', visible: true  },
  { key: 'tigerbet24',   label: 'TigerBet24', color: '#ff6b35', visible: true  },
  { key: 'jeetoyaaro',  label: 'JeetoYaaro', color: '#7b2d8b', visible: true  },
  { key: 'sunexch',      label: 'Sun Exch',   color: '#b3001b', visible: true  }, // sunexch.com
  { key: 'playsta',      label: 'Playsta',    color: '#84cc16', visible: true  }, // playsta.com
];
