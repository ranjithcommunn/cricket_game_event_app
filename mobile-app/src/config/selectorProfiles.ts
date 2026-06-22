export interface SelectorProfile {
  amountSelector: string;
  upButtonSelector: string;
  downButtonSelector: string;
}

// Developer-maintained registry — keyed by the "Selector Key" string a user
// picks in Settings for a given Type. NOT user-editable; only the key
// selection is. Replace these placeholder selectors once each site's real
// DOM structure has been inspected (see TECHNICAL_DESIGN.md §5.1).
export const SELECTOR_PROFILE_REGISTRY: Record<string, SelectorProfile> = {
  gameball: {
    amountSelector: '#stake-input',
    upButtonSelector: '.bet-up-btn',
    downButtonSelector: '.bet-down-btn',
  },
  gameballNoH777: {
    amountSelector: '#amount',
    upButtonSelector: '.up-btn',
    downButtonSelector: '.down-btn',
  },
  gameBallRadheExch: {
    amountSelector: 'input[name="stake"]',
    upButtonSelector: '[data-action="up"]',
    downButtonSelector: '[data-action="down"]',
  },
  gameBallIceExch: {
    amountSelector: '.stake-field',
    upButtonSelector: '.action-up',
    downButtonSelector: '.action-down',
  },
  gameBallLotusDollar: {
    amountSelector: '#stakeAmount',
    upButtonSelector: '#btnUp',
    downButtonSelector: '#btnDown',
  },
};
