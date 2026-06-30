// Each field is a list of fallback selectors — the injected script tries
// them in order and uses whichever one actually matches on the page that's
// currently open. This lets one Selector Key cover multiple site DOMs (e.g.
// a real betting site AND a test target) without the user having to switch
// keys depending on which URL they opened.
export interface SelectorProfile {
  amountSelectors: string[];
  upButtonSelectors: string[];
  downButtonSelectors: string[];
  // Optional — some sites show a second "Bet Confirmation" modal with its
  // own separate confirm button after the first Place Bet click. When set,
  // the click script auto-clicks the first match of these too, right after
  // the main button. Omit entirely for sites with no such modal.
  confirmButtonSelectors?: string[];
  // Optional — some sites' amount field is split into two separate
  // elements: a real (often hidden) <input> that's actually submitted with
  // the bet, and a purely cosmetic display element (e.g. a <span> driven by
  // an on-screen numeric keypad) that shows the number to the User but
  // isn't itself form-bound. When set, the fill watcher mirrors whatever it
  // writes to the real input onto the first match of these too, so the
  // on-screen number doesn't look stuck on the site's old default. Omit
  // entirely for sites where the amount field is a single normal input.
  amountDisplaySelectors?: string[];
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
    // 'input#stake' / '#bet_place_btn' = confirmed real selectors on
    // thetiger247.com's bet slip (a common white-label exchange template —
    // likely shared by several other allPanel sites on the same software).
    // Tag-qualified to 'input#stake' (not bare '#stake') after discovering
    // playinrace.com has an unrelated <span id="stake"> in its own bet
    // slip — a bare id selector doesn't care about element type, so it was
    // grabbing that span instead of falling through to playinrace's own
    // 'input[name="stake"]' selector below, and silently writing to a
    // .value property spans don't have.
    // '.inputset .stakeinput' / 'button.btn-send' = confirmed real selectors
    // on t10exchange.com (Angular app; the input's own id is dynamically
    // generated per-bet, so the stable selector is the wrapping class).
    // '.stake-ctn input.row-input' / 'button.place-btn' = confirmed real
    // selectors on mydada24.com (React/MUI app).
    // '#stakeInput' / 'button.border-border_color_placeBetBtn' = confirmed
    // real selectors on lotusbook.cricket (Tailwind app — picked the one
    // semantic class out of the utility-class soup on the button, since it
    // has no id). NOTE: the class is 'border-border_color_placeBetBtn'
    // (Tailwind's border-{customColor} utility) — originally registered
    // without the leading 'border-' prefix by mistake, so it silently never
    // matched until this typo was caught and fixed.
    // '#dcModalInput' / 'button.dcPlaceBetBtn' = previously confirmed real
    // selectors on playinrace.com (the amount field was a click-to-edit
    // input that only exists once you tap into the displayed value) — the
    // site has since been redesigned and neither selector matches the new
    // UI anymore. Kept as a harmless fallback in case an old version is
    // still live somewhere.
    // 'input[name="stake"]' = confirmed real selector on playinrace.com's
    // REDESIGNED bet slip. The visibly displayed stake (#stake) is now a
    // plain <span> driven by an on-screen numeric keypad, not a real
    // editable input — setting .value on it would do nothing meaningful.
    // But the slip's <form> also carries a real hidden
    // <input name="stake" type="hidden"> that the keypad keeps in sync and
    // that's what actually gets submitted with the bet, so that's the
    // element to fill instead. The site's Place Bet button
    // (class="btn-send placebet__") already matches the existing
    // 'button.btn-send' fallback below — only the amount fill was broken,
    // not the click. amountDisplaySelectors: '.betslip_stake' mirrors the
    // same fill onto the visible <span id="stake" class="typeing
    // betslip_stake"> so the on-screen number doesn't look stuck at the
    // site's old default while the (correctly updated) hidden input is
    // what actually gets submitted.
    // 'input.bs_stakes_i' / 'button.bs_pb' = confirmed real selectors on
    // Parker777.site (Angular app; button text is "Submit" not "Place Bet").
    // 'td.col-stake input' / '.bets-btn button[type="submit"]' = confirmed
    // real selectors on lotusbook9.co's regular Match Odds exchange slip.
    // Scoped via the stable structural wrapper rather than the input/
    // button's own classes, since those toggle between valid/invalid state
    // (e.g. "bets-disabled" vs "bets") and aren't reliable to match on
    // directly.
    // '.score-btn input.btn-input' / 'a[ng-click="ctrl.submitBet()"]' =
    // lotusbook9.co's separate "FANCY" market widget — a different
    // AngularJS component from the Match Odds slip above, same site. Its
    // Place Bet element is an <a>, not a <button>, and shares identical CSS
    // classes ("btn save dark-btn") with an adjacent "Update Bet" link, so
    // it's matched via the unambiguous ng-click handler attribute instead.
    // 'input[id^="bet-stake-"]' = confirmed real selector on sky24x7.co; its
    // Place Bet button already matches the existing 'button.btn-send'
    // fallback (same as t10exchange). The id has a per-selection numeric
    // suffix (bet-stake-0, bet-stake-1, ...), hence the prefix match.
    // 'input.bet-amt' / 'span.btn-place-bet' = confirmed real selectors on
    // r777.us's DESKTOP bet slip. The Place Bet element is actually a
    // <span>, not a <button> — .click() still works fine on it. Its
    // id="test" looked like a leftover dev placeholder, so matched via the
    // class instead. Tag-qualified to 'span.btn-place-bet' (not bare
    // '.btn-place-bet') after discovering royaleexch.com's quick
    // stake-increment buttons (+100, +1000, etc.) are real <button>
    // elements that also carry class "btn-place-bet" despite having
    // nothing to do with actually placing a bet — a bare class selector
    // doesn't care about element type, so it was grabbing whichever of
    // those was first/visible instead of ever reaching the real Submit
    // button (stake kept climbing instead of the bet ever being placed).
    // '.mobile-input-plus.float-right input.form-control' / '.place-bt-bet'
    // = r777.us's MOBILE bet slip — yet another site with a totally
    // different DOM on mobile vs desktop. The mobile amount input drops the
    // 'bet-amt' class entirely (generic 'form-control', still id="test"),
    // and the mobile button's class is 'place-bt-bet', not 'btn-place-bet'
    // (genuinely different string, not just reordered). The amount input is
    // scoped via '.float-right' since the same row also has an identical
    // Rate input right next to it that isn't float-right.
    // '.place-bet-stake input.form-control' / '.place-bet-action-buttons
    // button.btn-success' = confirmed real selectors on nitinn247.com's
    // DESKTOP bet slip (inline sidebar). Scoped via the structural wrapper
    // since the input/button only use generic Bootstrap classes that could
    // clash with unrelated elements.
    // 'input.stakeinput' / '.place-bet-btn-box button.btn-success' =
    // nitinn247.com's MOBILE bet slip (a popup modal) — a completely
    // different DOM from the desktop one above, despite being the same
    // site. Since the app always runs on a real mobile device, it only
    // ever hits this variant in practice — the desktop-only selectors
    // above never actually matched on-device. allpanelexch9.co's bet
    // modal uses byte-for-byte identical class names (place-bet-modal,
    // odd-stake-box, place-bet-btn-box, btn-success, etc.) — almost
    // certainly the same underlying white-label exchange platform under
    // different branding, so it shares this selector and the limitation
    // below.
    // KNOWN LIMITATION (nitinn247.com AND allpanelexch9.co, same
    // platform): the amount fill works fine, and these selectors
    // correctly match the real, visible, non-disabled Place Bet button —
    // confirmed via DevTools on both sites. But the click never registers
    // a bet. Verified root cause on both: a manual human tap places the
    // bet fine, but our injectJavaScript .click() (an untrusted synthetic
    // event) is silently ignored — this platform's click handler
    // deliberately rejects non-trusted clicks as anti-bot protection.
    // There is no JS-level workaround for this (browsers don't allow
    // scripts to forge event.isTrusted). The only real fix would be a
    // native Android module dispatching a genuine touch event at the
    // button's on-screen coordinates — previously declined as out of
    // scope for a single site; now affects at least two, so worth
    // revisiting if more sites on this platform turn up.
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
    // confirmButtonSelectors: 'a[ng-click="modalOptions.ok()"]' = confirmed
    // real selector on lotusbook9.co's regular Match Odds slip — after
    // clicking the slip's own Place Bet button, this site pops up a SECOND
    // "Bet Confirmation" modal with its own separate Place Bet link (same
    // ng-click attribute pattern as the FANCY widget above, but this is a
    // distinct generic Angular confirm-modal, not the FANCY market itself).
    // 'input[placeholder="Stake"]' / 'button.btn-bet' = confirmed real
    // selectors on charlie777.com (Angular/Materialize app). The Stake
    // input is scoped via its own distinct placeholder text (the adjacent
    // odds-value input has no placeholder, it's pre-filled), and the button
    // via its semantic class — no id on either element.
    // '.place-bet-modal button.btn-primary' = confirmed real button
    // selector on royaleexch.com — same white-label platform as
    // allpanelexch9.co (identical 'input.stakeinput' amount field, already
    // covered by the existing selector below), but this site's submit
    // button is plain Bootstrap ("btn btn-primary btn-block", text
    // "Submit") instead of allpanelexch9's '.place-bet-btn-box
    // button.btn-success'. Scoped via the modal wrapper since
    // 'btn-primary' alone is too generic/common to risk matching
    // unrelated buttons on other sites sharing this profile.
    // 'input[id^="betAmount"]' = confirmed real selector on 23wickets.com
    // (Angular app; id has a per-market numeric suffix, same pattern as
    // sky24x7's bet-stake-N). Its class list does include "stakeinput" so
    // the existing bare 'input.stakeinput' fallback would likely also
    // match it eventually, but given that exact class already caused a
    // cross-site collision once (royaleexch.com's odds field), preferring
    // this more specific id-prefix selector first avoids relying on it.
    // The Place Bet button (class="btn btn-send", disabled until a stake
    // is entered) already matches the existing 'button.btn-send' fallback
    // below. It also carries data-bs-toggle="modal"
    // data-bs-target="#ageconfirmationModal" — confirmed a one-time site
    // consent gate (shown once, then suppressed for the rest of the
    // session), not a per-bet confirmation, so no confirmButtonSelectors
    // needed for it.
    // 'input#outlined-adornment-weight' / '.w-65.shadow-md.cursor-pointer'
    // = confirmed real selectors on shiv567.com (React/MUI + Tailwind
    // app). The id is MUI's own unrenamed boilerplate id (not site-
    // specific — could collide if another site reuses the same uncustomized
    // component), tag-qualified defensively. The Place Bet element is a
    // plain non-semantic <div onClick> (no real <button>, no id, no
    // semantic class — common in Tailwind-styled React apps), so it's
    // matched via its more distinctive utility classes (w-65 + shadow-md
    // together aren't shared by the adjacent "Clear All" div, which uses
    // w-1/3 + shadow-sm instead). .click() still works since React's
    // synthetic event system reacts to a real dispatched click regardless
    // of element type.
    // 'input[formcontrolname="stake"]' / '.confirmation-buttons
    // button.submit' = confirmed real selectors on lotusbookx247.com
    // (Angular app). The amount input has no id, matched via its Angular
    // formControlName attribute instead (precise and stable regardless of
    // CSS class churn). The button's own class is just "submit" — far too
    // generic/risky to use bare given how many other forms across other
    // sites in this profile could have a plain ".submit" button — scoped
    // via its wrapper instead.
    // '.justify-between.mx-2.gap-2 > input' / '.bg-green-600.border-green-700'
    // = confirmed real selectors on hydbook.in (Tailwind-utility-only React
    // app, no semantic class or id anywhere — same fragile pattern as
    // shiv567.com). The Stake input and the Rate/Odds input share near-
    // identical classes, so they can't be told apart by class alone —
    // disambiguated structurally instead: Stake is a direct child of its
    // flex row wrapper, while Rate/Odds is nested one level deeper inside a
    // separate sibling div (its own -/+ stepper group). Originally also
    // required [inputmode="numeric"] on the input (present when inspected
    // via Chrome DevTools), but that didn't match in the real on-device
    // WebView — likely set conditionally by the site's own JS feature
    // detection and not always present — so the attribute requirement was
    // dropped; the direct-child structural position alone is already
    // sufficient to exclude the Rate/Odds input. The Place Bet button has
    // no id/semantic class either, matched via its green color classes vs
    // the adjacent red "Reset" button's bg-red-600.
    // 'input.profit-input' / 'button.place-but' = confirmed real selectors
    // on nammabook365.com (Vue.js app). Both reasonably specific/semantic
    // class names, no scoping wrapper needed.
    amountSelectors: [
      '#stake-input',
      'input[placeholder="Enter amount"]',
      'input#stake',
      'input[formcontrolname="stake"]',
      '.justify-between.mx-2.gap-2 > input',
      'input.profit-input',
      '.inputset .stakeinput',
      '.stake-ctn input.row-input',
      '#stakeInput',
      '#dcModalInput',
      'input.bs_stakes_i',
      'td.col-stake input',
      'input[id^="bet-stake-"]',
      'input[id^="betAmount"]',
      'input#outlined-adornment-weight',
      'input.bet-amt',
      '.place-bet-stake input.form-control',
      'input[placeholder^="Min Stake"]',
      '.bet-amount-box input.form-control',
      // 'input[name="stake"]' deliberately checked BEFORE the broader
      // 'input.stakeinput' below — royaleexch.com reuses the "stakeinput"
      // class on a non-stake (odds) field too, so the looser class
      // selector would otherwise grab that wrong-but-visible field first
      // and never get a chance to fall through to the precise one. The
      // attribute selector is unambiguous regardless of array order, so
      // promoting it earlier is safe for every other site already using
      // either selector.
      'input[name="stake"]',
      'input.stakeinput',
      '.mobile-input-plus.float-right input.form-control',
      '.score-btn input.btn-input',
      'input[placeholder="Stake"]',
    ],
    upButtonSelectors: [
      '.bet-up-btn',
      '#bet_place_btn',
      'button.btn-send',
      'button.place-btn',
      'button.border-border_color_placeBetBtn',
      'button.dcPlaceBetBtn',
      'button.bs_pb',
      '.bets-btn button[type="submit"]',
      'span.btn-place-bet',
      '.place-bet-action-buttons button.btn-success',
      'button.btn-placebet',
      '.place-bet-btn button.btn-primary',
      '.place-bet-btn-box button.btn-success',
      '.place-bt-bet',
      'a[ng-click="ctrl.submitBet()"]',
      'button.btn-bet',
      '.place-bet-modal button.btn-primary',
      '.w-65.shadow-md.cursor-pointer',
      '.confirmation-buttons button.submit',
      '.bg-green-600.border-green-700',
      'button.place-but',
      'button[type="submit"]',
    ],
    downButtonSelectors: [
      '.bet-down-btn',
      '#bet_place_btn',
      'button.btn-send',
      'button.place-btn',
      'button.border-border_color_placeBetBtn',
      'button.dcPlaceBetBtn',
      'button.bs_pb',
      '.bets-btn button[type="submit"]',
      'span.btn-place-bet',
      '.place-bet-action-buttons button.btn-success',
      'button.btn-placebet',
      '.place-bet-btn button.btn-primary',
      '.place-bet-btn-box button.btn-success',
      '.place-bt-bet',
      'a[ng-click="ctrl.submitBet()"]',
      'button.btn-bet',
      '.place-bet-modal button.btn-primary',
      '.w-65.shadow-md.cursor-pointer',
      '.confirmation-buttons button.submit',
      '.bg-green-600.border-green-700',
      'button.place-but',
      'button[type="submit"]',
    ],
    confirmButtonSelectors: ['a[ng-click="modalOptions.ok()"]'],
    amountDisplaySelectors: ['.betslip_stake'],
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
