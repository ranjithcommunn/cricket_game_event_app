// Each field is a list of fallback selectors — the injected script tries
// them in order and uses whichever one actually matches on the page that's
// currently open. This lets one Selector Key cover multiple site DOMs (e.g.
// a real betting site AND a test target) without the user having to switch
// keys depending on which URL they opened.
export interface SelectorProfile {
  amountSelectors: string[];
  upButtonSelectors: string[];
  downButtonSelectors: string[];
}

// Developer-maintained registry — keyed by the "Selector Key" string a user
// picks in Settings for a given Type. NOT user-editable; only the key
// selection is. Replace these placeholder selectors once each site's real
// DOM structure has been inspected (see TECHNICAL_DESIGN.md §5.1).
export const SELECTOR_PROFILE_REGISTRY: Record<string, SelectorProfile> = {
  gameball: {
    // '#stake-input' / '.bet-up-btn' / '.bet-down-btn' = real allPanel sites.
    // 'input[placeholder="Enter amount"]' / 'button[type="submit"]' =
    // onecommunn.com test target (single submit button for both directions).
    amountSelectors: ['#stake-input', 'input[placeholder="Enter amount"]'],
    upButtonSelectors: ['.bet-up-btn', 'button[type="submit"]'],
    downButtonSelectors: ['.bet-down-btn', 'button[type="submit"]'],
  },
  gameballNoH777: {
    amountSelectors: ['#amount'],
    upButtonSelectors: ['.up-btn'],
    downButtonSelectors: ['.down-btn'],
  },
  gameBallRadheExch: {
    amountSelectors: ['input[name="stake"]'],
    upButtonSelectors: ['[data-action="up"]'],
    downButtonSelectors: ['[data-action="down"]'],
  },
  gameBallIceExch: {
    amountSelectors: ['.stake-field'],
    upButtonSelectors: ['.action-up'],
    downButtonSelectors: ['.action-down'],
  },
  gameBallLotusDollar: {
    amountSelectors: ['#stakeAmount'],
    upButtonSelectors: ['#btnUp'],
    downButtonSelectors: ['#btnDown'],
  },
  communnTest: {
    amountSelectors: ['input[placeholder="Enter amount"]'],
    upButtonSelectors: ['button[type="submit"]'],
    downButtonSelectors: ['button[type="submit"]'],
  },
};
