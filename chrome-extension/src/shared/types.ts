export interface AuthState {
  token: string;
  refreshToken: string;
  userId: string;
  username: string;
  name: string;
  role: string;
}

export interface SiteConfig {
  url: string;
  urlType: string;   // 'allPanel' | 'lordsExchange' etc. from backend
  stake: number;
  active: boolean;
  copyEnabled?: boolean; // mirror bets to this site when another same-type site places a bet
  oneClickEnabled?: boolean; // enable site's native 1-Click Betting before admin-signal execution
  parent?: boolean; // hover-arm source site for the hover-one-click prototype (only one at a time)
}

export interface UserSettings {
  defaultStake: number;
  direction: 'up' | 'down';
  selectorKeys: {
    allPanel: string;       // 'gameball' | 'gameballAntiBot'
    lordsExchange: string;  // 'gameBallLordsExch'
    [key: string]: string;
  };
}

export type ExtMessage =
  | { type: 'SIGNAL'; direction: 'up' | 'down' }
  | { type: 'UPDATE_STAKE'; stake: number }
  | { type: 'SET_ACTIVE'; active: boolean }
  | { type: 'GET_STATUS' }
  | { type: 'STATUS'; connected: boolean; username: string }
  | { type: 'KEEPALIVE' };
