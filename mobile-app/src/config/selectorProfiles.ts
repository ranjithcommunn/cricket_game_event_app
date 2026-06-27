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
    // '#stake-input' / '.bet-up-btn' / '.bet-down-btn' = original placeholder
    // guess, kept in case some allPanel site matches it.
    // 'input[placeholder="Enter amount"]' / 'button[type="submit"]' =
    // onecommunn.com test target (single submit button for both directions).
    // '#stake' / '#bet_place_btn' = confirmed real selectors on
    // thetiger247.com's bet slip (a common white-label exchange template —
    // likely shared by several other allPanel sites on the same software).
    // '.inputset .stakeinput' / 'button.btn-send' = confirmed real selectors
    // on t10exchange.com (Angular app; the input's own id is dynamically
    // generated per-bet, so the stable selector is the wrapping class).
    // '.stake-ctn input.row-input' / 'button.place-btn' = confirmed real
    // selectors on mydada24.com (React/MUI app).
    // '#stakeInput' / 'button.border_color_placeBetBtn' = confirmed real
    // selectors on lotusbook.cricket (Tailwind app — picked the one
    // semantic class out of the utility-class soup on the button, since it
    // has no id).
    // '#dcModalInput' / 'button.dcPlaceBetBtn' = confirmed real selectors on
    // playinrace.com (the amount field is a click-to-edit input that only
    // exists once you tap into the displayed value).
    // 'input.bs_stakes_i' / 'button.bs_pb' = confirmed real selectors on
    // Parker777.site (Angular app; button text is "Submit" not "Place Bet").
    // 'td.col-stake input' / '.bets-btn button[type="submit"]' = confirmed
    // real selectors on lotusbook9.co. Scoped via the stable structural
    // wrapper rather than the input/button's own classes, since those toggle
    // between valid/invalid state (e.g. "bets-disabled" vs "bets") and
    // aren't reliable to match on directly.
    // 'input[id^="bet-stake-"]' = confirmed real selector on sky24x7.co; its
    // Place Bet button already matches the existing 'button.btn-send'
    // fallback (same as t10exchange). The id has a per-selection numeric
    // suffix (bet-stake-0, bet-stake-1, ...), hence the prefix match.
    // 'input.bet-amt' / '.btn-place-bet' = confirmed real selectors on
    // r777.us. The Place Bet element is actually a <span>, not a <button> —
    // .click() still works fine on it. Its id="test" looked like a leftover
    // dev placeholder, so matched via the class instead.
    // '.place-bet-stake input.form-control' / '.place-bet-action-buttons
    // button.btn-success' = confirmed real selectors on nitinn247.com.
    // Scoped via the structural wrapper since the input/button only use
    // generic Bootstrap classes that could clash with unrelated elements.
    // 'input[placeholder^="Min Stake"]' / 'button.btn-placebet' = confirmed
    // real selectors on khalifa365.com (Angular app; the input has no
    // id/unique class at all, matched via its placeholder prefix instead in
    // case the exact min-stake number in it varies by market).
    // '.bet-amount-box input.form-control' / '.place-bet-btn button.btn-
    // primary' = confirmed real selectors on silverbet777.club. Scoped via
    // the wrapper since the button's "btn-primary" class alone would also
    // exist on plenty of other unrelated buttons site-wide, and the
    // sibling "Clear" button uses "btn-danger" so scoping avoids ambiguity.
    // The Back/Lay direction choice happens when the User manually taps an
    // odds cell to open the bet slip, *before* our automation runs — by the
    // time a signal arrives, only the Place Bet click is left to automate,
    // so both directions point at the same button here too.
    amountSelectors: [
      '#stake-input',
      'input[placeholder="Enter amount"]',
      '#stake',
      '.inputset .stakeinput',
      '.stake-ctn input.row-input',
      '#stakeInput',
      '#dcModalInput',
      'input.bs_stakes_i',
      'td.col-stake input',
      'input[id^="bet-stake-"]',
      'input.bet-amt',
      '.place-bet-stake input.form-control',
      'input[placeholder^="Min Stake"]',
      '.bet-amount-box input.form-control',
    ],
    upButtonSelectors: [
      '.bet-up-btn',
      '#bet_place_btn',
      'button.btn-send',
      'button.place-btn',
      'button.border_color_placeBetBtn',
      'button.dcPlaceBetBtn',
      'button.bs_pb',
      '.bets-btn button[type="submit"]',
      '.btn-place-bet',
      '.place-bet-action-buttons button.btn-success',
      'button.btn-placebet',
      '.place-bet-btn button.btn-primary',
      'button[type="submit"]',
    ],
    downButtonSelectors: [
      '.bet-down-btn',
      '#bet_place_btn',
      'button.btn-send',
      'button.place-btn',
      'button.border_color_placeBetBtn',
      'button.dcPlaceBetBtn',
      'button.bs_pb',
      '.bets-btn button[type="submit"]',
      '.btn-place-bet',
      '.place-bet-action-buttons button.btn-success',
      'button.btn-placebet',
      '.place-bet-btn button.btn-primary',
      'button[type="submit"]',
    ],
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
  // lordsx.com (Lords Exch) — shadcn/ui Tailwind app with no semantic
  // classes or ids on either element, so scoped via the one stable
  // attribute available: the input's placeholder text and the button's
  // shadcn data-slot/data-variant attributes.
  gameBallLordsExch: {
    amountSelectors: ['input[placeholder="Enter Stake"]'],
    upButtonSelectors: ['button[data-slot="button"][data-variant="secondary"]'],
    downButtonSelectors: ['button[data-slot="button"][data-variant="secondary"]'],
  },
  communnTest: {
    amountSelectors: ['input[placeholder="Enter amount"]'],
    upButtonSelectors: ['button[type="submit"]'],
    downButtonSelectors: ['button[type="submit"]'],
  },
};
