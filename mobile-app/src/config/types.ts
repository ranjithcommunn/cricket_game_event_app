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
] as const;

export type TypeKey = (typeof TYPE_KEYS)[number];

export interface TypeTile {
  key: TypeKey;
  label: string;
  color: string;
}

// Matches the Home-tab tile grid from the reference screenshots.
export const TYPE_TILES: TypeTile[] = [
  { key: 'allPanel', label: 'All Panel', color: '#2ec4b6' },
  { key: 'world777', label: 'World 777', color: '#9b5de5' },
  { key: 'newWorld', label: 'New World', color: '#f3a712' },
  { key: 'noh555', label: 'NOH 555', color: '#5e60ce' },
  { key: 'lordsExchange', label: 'Lords Exch', color: '#e8457c' },
  { key: 'radheExchange', label: 'Radhe Exch', color: '#f08a4b' },
  { key: 'tenExchange', label: 'Ten Exch', color: '#a8e063' },
  { key: 'lotus', label: 'Lotus', color: '#f25c54' },
  { key: 'lotusDollar', label: 'Lotus $', color: '#48cae4' },
  { key: 'iceExchange', label: 'Ice Exch', color: '#f9c74f' },
  { key: 'iceExchange2', label: 'Ice Exch 2', color: '#f4a6c0' },
];
