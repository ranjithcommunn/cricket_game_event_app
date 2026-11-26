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
// visible: false → hidden in Home and Settings until explicitly re-enabled.
export const TYPE_TILES: TypeTile[] = [
  { key: 'allPanel',      label: 'All Panel',  color: '#2ec4b6', visible: true  },
  { key: 'lordsExchange', label: 'Lords Exch', color: '#e8457c', visible: true  },
  { key: 'world777',      label: 'World 777',  color: '#9b5de5', visible: false },
  { key: 'newWorld',      label: 'New World',  color: '#f3a712', visible: false },
  { key: 'noh555',        label: 'NOH 555',    color: '#5e60ce', visible: false },
  { key: 'radheExchange', label: 'Radhe Exch', color: '#f08a4b', visible: false },
  { key: 'tenExchange',   label: 'Ten Exch',   color: '#a8e063', visible: true  },
  { key: 'lotus',         label: 'Lotus',      color: '#f25c54', visible: false },
  { key: 'lotusDollar',   label: 'Lotus $',    color: '#48cae4', visible: false },
  { key: 'iceExchange',   label: 'Ice Exch',   color: '#f9c74f', visible: false },
  { key: 'iceExchange2',  label: 'Ice Exch 2', color: '#f4a6c0', visible: false },
  { key: 'betexch',       label: 'BetExch',    color: '#43aa8b', visible: true  },
  { key: 'bsf111',        label: 'BSF111',     color: '#e76f51', visible: true  },
  { key: 'tigerbet24',   label: 'TigerBet24', color: '#ff6b35', visible: true  },
  { key: 'jeetoyaaro',  label: 'JeetoYaaro', color: '#7b2d8b', visible: true  },
  { key: 'lemonbets',    label: 'LemonBets',  color: '#c79a00', visible: true  },
  { key: 'hublibook',    label: 'HubliBook',  color: '#2a6fdb', visible: true  },
  { key: 'parker789',    label: 'Parker789',  color: '#3f37c9', visible: true  },
];
