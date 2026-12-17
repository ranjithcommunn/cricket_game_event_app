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
// NOTE: three tiles below are deliberately mismatched - LemonBets, HubliBook
// and Parker789 ride on the spare 'lotus', 'iceExchange' and 'radheExchange'
// keys. They were added in November while the production server was
// unverified after the malware and could not be redeployed, so a brand-new
// key would have been rejected with a 400 by both the Add URL and the Save
// Settings endpoints. The label is client-side, so only the stored `type`
// string is off.
//
// Sun Exch does NOT do this: the backend was redeployed on 2026-12-17 and
// carries a real 'sunexch' key. New sites should follow that pattern.
//
// TODO: give LemonBets, HubliBook and Parker789 real keys too and migrate
// the saved URLs and selectorKeys off the three spares. Needs a data
// migration, not just a deploy, so it is deliberately not bundled here.
export const TYPE_TILES: TypeTile[] = [
  { key: 'allPanel',      label: 'All Panel',  color: '#2ec4b6', visible: true  },
  { key: 'lordsExchange', label: 'Lords Exch', color: '#e8457c', visible: true  },
  { key: 'world777',      label: 'World 777',  color: '#9b5de5', visible: false },
  { key: 'newWorld',      label: 'New World',  color: '#f3a712', visible: false },
  { key: 'noh555',        label: 'NOH 555',    color: '#5e60ce', visible: false },
  { key: 'radheExchange', label: 'Parker789',  color: '#3f37c9', visible: true  }, // parker789.com
  { key: 'tenExchange',   label: 'Ten Exch',   color: '#a8e063', visible: true  }, // tenexch.com
  { key: 'lotus',         label: 'LemonBets',  color: '#c79a00', visible: true  }, // lemonbets.co
  { key: 'lotusDollar',   label: 'Lotus $',    color: '#48cae4', visible: false },
  { key: 'iceExchange',   label: 'HubliBook',  color: '#2a6fdb', visible: true  }, // hublibook.app
  { key: 'iceExchange2',  label: 'Ice Exch 2', color: '#f4a6c0', visible: false },
  { key: 'betexch',       label: 'BetExch',    color: '#43aa8b', visible: true  },
  { key: 'bsf111',        label: 'BSF111',     color: '#e76f51', visible: true  },
  { key: 'tigerbet24',   label: 'TigerBet24', color: '#ff6b35', visible: true  },
  { key: 'jeetoyaaro',  label: 'JeetoYaaro', color: '#7b2d8b', visible: true  },
  { key: 'sunexch',      label: 'Sun Exch',   color: '#b3001b', visible: true  }, // sunexch.com
  { key: 'playsta',      label: 'Playsta',    color: '#84cc16', visible: true  }, // playsta.com
];
