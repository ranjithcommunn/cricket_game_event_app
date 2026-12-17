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
  // When true, the click script does NOT call .click() on the Place Bet
  // button. Instead it reports the button's on-screen coordinates back to
  // React Native, which dispatches a real Android MotionEvent at those
  // coordinates. This makes event.isTrusted === true in the site's JS,
  // bypassing anti-bot guards that reject synthetic clicks. Use only for
  // sites confirmed to check isTrusted (cric777.co, nitinn247.com,
  // allpanelexch9.co); leave omitted/false for all others.
  nativeTap?: boolean;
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
    // 'input[id^="stake_"]' / 'button.btn-betplace' = confirmed real selectors
    // on 247horses.com. The stake input id has a per-selection numeric suffix
    // (stake_83801504, etc.), matched via prefix. The Place Bet button carries
    // the semantic class 'btn-betplace' which is unambiguous site-wide.
    // '.bet-mobile-show input.form-control' = confirmed real stake selector on
    // gamewin247.com. The slip has three form-control inputs: Odds (readonly,
    // inside .select-digit desktop), Stake (tel type, inside
    // .bet-mobile-show .select-digit), and a bare number input with .bet-mobile.
    // Scoped via .bet-mobile-show to unambiguously hit the mobile stake field.
    // Place Bet button uses 'btn-betplace' (already covered by 247horses entry).
    // 'input#fancyBet' / '.placeBetCol input[type="button"]' /
    // 'input[value^="PLACE BET"]' = confirmed real Place Bet selectors on
    // cric777.co (Angular 2+ app). The submit element is an <input type=
    // "button"> inside a *ngIf wrapper (.placeBetCol) — Angular only renders
    // it once the stake form control is valid, so it may not exist in the DOM
    // until our fill triggers Angular's change detection. Multiple selectors
    // given as fallbacks: id-based, structural, and value-text-based.
    // Stake input uses id="bet-stake-0" covered by 'input[id^="bet-stake-"]'.
    // 'input.betStack-inputInp:not([disabled])' = confirmed real stake selector
    // on winplayexch.com (Vue.js app). Two betStack-inputInp inputs exist —
    // Odds (disabled+readonly) and Stake (neither) — :not([disabled]) cleanly
    // picks the editable one without fragile nth-child or placeholder matching.
    // Place Bet button has class 'place-bet', already covered by laxmi100 entry.
    // '.bet-table input.form-control:not([readonly])' / 'button.btn-po' =
    // confirmed real selectors on run321.games (Angular app). Two form-control
    // inputs in the slip — Odds (readonly) and Stake (not readonly, type=number)
    // — :not([readonly]) cleanly disambiguates. Place Bet button carries 'btn-po'
    // class (adjacent Cancel is 'btn-co'); button starts disabled until stake
    // is entered but our click script already force-enables before clicking.
    // 'span#stake' / 'a#placeBet' = confirmed real selectors on 9wicket.com.
    // This site's stake field is a <span> (not an <input>) filled by a custom
    // numpad — setFieldValue now handles non-input elements via .textContent.
    // The Place Bet element is an <a> with a 'disable' CSS class (not the HTML
    // disabled attribute) that the site normally removes once stake is set. Our
    // click script removes the disabled attribute + forces .disabled=false, and
    // .click() on an <a> fires regardless of CSS class — the site's handler
    // should still process the bet since the stake span is already populated.
    // 'input[pbautofocus]' = confirmed real stake selector on baazi567.com,
    // cric365day.com, AND gamexch.com (Angular apps on the same white-label
    // platform). gamexch's Place Bet button uses 'btn-bet' class (already
    // covered by charlie777 entry below).
    // The slip has two number inputs — Rate/Odds (no directive) and Custom/Stake
    // (pbautofocus Angular directive) — the directive attribute is the cleanest
    // unambiguous discriminator. baazi567's Place Bet button uses 'btn-bet'
    // class (covered by charlie777 entry); cric365day's button uses a dynamic
    // id="btnPlaceBet{N}" matched via prefix 'button[id^="btnPlaceBet"]'.
    // 'input[placeholder="Stack"]' / 'button.btn-place-bet' = confirmed real
    // selectors on star111.live (Vue.js app). The stake input's placeholder
    // is "Stack" (site typo, not "Stake"). The adjacent Odds input shares the
    // same class/name attributes so the placeholder is the only reliable
    // differentiator. The Place Bet button has a semantic 'btn-place-bet'
    // class unambiguous on the page.
    // '.mv-stakes input.form-control' / 'button.place-bet-btn' = confirmed
    // real selectors on eaglebook365.club (Vue.js app). Two form-control
    // inputs exist in the slip — one for Odds (disabled) and one for Stake
    // inside .mv-stakes — scoped via wrapper to avoid ambiguity. The Place
    // Bet button's 'place-bet-btn' class is distinct from star111's
    // 'btn-place-bet' (different word order, different site).
    // 'input.set-stake-form-input' / 'button.place-bet' = confirmed real
    // selectors on laxmi100.co. Two text inputs in the slip — Odds (no
    // class) and Stake ('set-stake-form-input') — the unique class is the
    // only safe discriminator. The Place Bet button carries the plain
    // 'place-bet' class (different from eaglebook's 'place-bet-btn' and
    // star111's 'btn-place-bet').
    // '.custom-btn input[type="number"]' = confirmed real selector on
    // mgm91.net's Bookmaker/Fancy bet slip (Angular app). The Custom stake
    // box starts pre-filled with placeholder/value "Custom" until tapped and
    // also carries 'pbautofocus' like several other sites above, but scoping
    // via the wrapping '.custom-btn' div (its own unambiguous structural
    // parent, confirmed via DevTools) is used as the primary match and
    // placed before the bare 'input[pbautofocus]' fallback in case mgm91's
    // adjacent Rate/Odds field ever carries the same directive.
    amountSelectors: [
      '#stake-input',
      'input[placeholder="Enter amount"]',
      'input#stake',
      'input[id^="stake_"]',
      '.bet-mobile-show input.form-control',
      'input[placeholder="Stack"]',
      '.mv-stakes input.form-control',
      'input.set-stake-form-input',
      'input.betStack-inputInp:not([disabled])',
      '.bet-table input.form-control:not([readonly])',
      'span#stake',
      '.custom-btn input[type="number"]',
      'input[pbautofocus]',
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
      'input.MuiInputBase-inputAdornedEnd:not(.MuiInputBase-inputAdornedStart)',
      'input#outlined-adornment-weight[placeholder="0"]',
      'input#outlined-adornment-weight',
      '.BetPlacing__stake input.native-input',
      // r777.us has two input.bet-amt (rate + stake); scoped selectors must
      // come before the bare one so the stake input wins as primary target.
      '.mobile-input-plus.float-right input.bet-amt',
      '.mobile-input-plus.float-right input.form-control',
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
      'input.stakeinput.w-100',
      'input.stakeinput',
      '.mobile-input-plus.float-right input.form-control',
      '.score-btn input.btn-input',
      'input[placeholder="Stake"]',
      // lotusbook9.art — confirmed real selector. This <input> is readonly
      // with inputmode="none"; it can only be filled via its own on-screen
      // numpad (see '.lotus-mobile-stake-keypad' in buildInjectionScript.ts),
      // never by writing .value directly like a normal typable input.
      'input.lotus-betslip-card__stake-input',
      // 7lotus.live — confirmed real selector. Same brand as lotusbook9.art
      // but a rewritten Next.js/Tailwind frontend carrying none of the
      // lotus-* classes. The input's id is dynamic (event/market ids) yet
      // always ends in '-stake-input'. Unlike lotusbook9's field this one is
      // not readonly (inputmode="decimal"), so the normal direct-write path
      // handles it with no numpad simulation needed.
      'input[id$="-stake-input"]',
    ],
    upButtonSelectors: [
      '.bet-up-btn',
      '.place-bet-btn-box button.btn-success',
      '.place-bet-action-buttons button.btn-success',
      '.place-bet-modal button.btn-primary',
      'button.ready-place-bet-btn',
      'button.BetPlacing__btn--place',
      'button.btn-betplace',
      'button.btn-place-bet',
      'button.place-bet-btn',
      'button.place-bet',
      'input#fancyBet',
      '.placeBetCol input[type="button"]',
      'input[value^="PLACE BET"]',
      'button.btn-po',
      'a#placeBet',
      'button[id^="btnPlaceBet"]',
      '#bet_place_btn',
      'button.btn-send',
      'button.place-btn',
      'button.border-border_color_placeBetBtn',
      'button.dcPlaceBetBtn',
      'button.bs_pb',
      '.bets-btn button[type="submit"]',
      'span.btn-place-bet',
      'button.btn-placebet',
      '.place-bet-btn button.btn-primary',
      '.place-bt-bet',
      'a[ng-click="ctrl.submitBet()"]',
      'button.btn-bet',
      '.w-65.shadow-md.cursor-pointer',
      '.confirmation-buttons button.submit',
      // sam247online.com: submit button is inside .footer wrapper
      '.footer button.submit',
      '.bg-green-600.border-green-700',
      'button.place-but',
      // playinboss.com / playinmatch99.com
      'button.placeBetBtn',
      // tigerbet24.com
      '.bet-input-container button.btn-success',
      // jeetoyaaro.com — Place Bet has class "placebg"; Cancel has "cancelbg"
      'button.placebg',
      'button[type="submit"]',
      // strikerate365.com — Place Bet button has zero semantic classes/id
      // (confirmed real DOM); matched by exact visible text instead via the
      // 'text:' prefix convention (see queryFirstMatch in
      // buildInjectionScript.ts). Kept last so it never wins over a real
      // site-specific selector above.
      // lotusbook9.art — confirmed real selector (single shared Place
      // Bet button for both Back/Lay and Fancy Yes/No markets).
      'button.lotus-betslip-place-btn',
      // 7lotus.live — Place Bet button carries only Tailwind utilities plus
      // custom theme tokens, so title="Place bet" is the stable
      // discriminator. Its text content is "Place0" (stake appended), so the
      // 'text:' fallback below would never match it.
      'button[title="Place bet"]',
      'text:Place Bet',
    ],
    downButtonSelectors: [
      '.bet-down-btn',
      '.place-bet-btn-box button.btn-success',
      '.place-bet-action-buttons button.btn-success',
      '.place-bet-modal button.btn-primary',
      'button.ready-place-bet-btn',
      'button.BetPlacing__btn--place',
      'button.btn-betplace',
      'button.btn-place-bet',
      'button.place-bet-btn',
      'button.place-bet',
      'input#fancyBet',
      '.placeBetCol input[type="button"]',
      'input[value^="PLACE BET"]',
      'button.btn-po',
      'a#placeBet',
      'button[id^="btnPlaceBet"]',
      '#bet_place_cnt',
      'button.btn-send',
      'button.place-btn',
      'button.border-border_color_placeBetBtn',
      'button.dcPlaceBetBtn',
      'button.bs_pb',
      '.bets-btn button[type="submit"]',
      'span.btn-place-bet',
      'button.btn-placebet',
      '.place-bet-btn button.btn-primary',
      '.place-bt-bet',
      'a[ng-click="ctrl.submitBet()"]',
      'button.btn-bet',
      '.w-65.shadow-md.cursor-pointer',
      '.confirmation-buttons button.submit',
      // sam247online.com: submit button is inside .footer wrapper
      '.footer button.submit',
      '.bg-green-600.border-green-700',
      'button.place-but',
      // playinboss.com / playinmatch99.com
      'button.placeBetBtn',
      // tigerbet24.com
      '.bet-input-container button.btn-success',
      'button[type="submit"]',
      // strikerate365.com — Place Bet button has zero semantic classes/id
      // (confirmed real DOM); matched by exact visible text instead via the
      // 'text:' prefix convention (see queryFirstMatch in
      // buildInjectionScript.ts). Kept last so it never wins over a real
      // site-specific selector above.
      // lotusbook9.art — confirmed real selector (single shared Place
      // Bet button for both Back/Lay and Fancy Yes/No markets).
      'button.lotus-betslip-place-btn',
      // 7lotus.live — Place Bet button carries only Tailwind utilities plus
      // custom theme tokens, so title="Place bet" is the stable
      // discriminator. Its text content is "Place0" (stake appended), so the
      // 'text:' fallback below would never match it.
      'button[title="Place bet"]',
      'text:Place Bet',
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
    upButtonSelectors: ['button[data-slot="button"][data-variant="default"]'],
    downButtonSelectors: ['button[data-slot="button"][data-variant="default"]'],
  },
  // bsf111.com — React/Next.js app with a button-based numpad for stake entry.
  // No <input> for stake — the <p> element shows the current value (driven by
  // React state, so textContent writes are ignored). tryNumpadFill handles this:
  // it finds .animate-fade-up .grid.grid-cols-3 as the numpad container, clicks
  // "C" to clear, then clicks each digit button to build the stake. Place Bet
  // element is the green "Done" button (.bg-green-500) inside .animate-fade-up.
  // URL routing: query-param based (/user/match?match_id={eventId}).
  bsf111: {
    amountSelectors: ['.animate-fade-up p.text-center.text-xl', '.animate-fade-up p.text-xl'],
    upButtonSelectors: ['.animate-fade-up button.bg-green-500'],
    downButtonSelectors: ['.animate-fade-up button.bg-green-500'],
  },
  // exchbet365.live (BETEXCH) — Bootstrap/jQuery site.
  // Stake: id="stakeValue" + class="stake-input" on the same input; scoped
  // fallback via the slip wrapper in case another form-control input appears.
  // Place Bet: separate buttons for match (#placeBetButton/.placebet) and
  // fancy (#placeFancyBetButton/.placefancy) — site shows the correct one
  // based on which market the user tapped. Both listed as fallbacks so either
  // market type works without needing a separate profile.
  betexch: {
    amountSelectors: [
      'input#stakeValue',
      'input.stake-input',
      '#placeBetSilp input.form-control:not([readonly])',
    ],
    upButtonSelectors: [
      'button#placeBetButton',
      'button.placebet',
      'button#placeFancyBetButton',
      'button.placefancy',
    ],
    downButtonSelectors: [
      'button#placeBetButton',
      'button.placebet',
      'button#placeFancyBetButton',
      'button.placefancy',
    ],
  },
  communnTest: {
    amountSelectors: ['input[placeholder="Enter amount"]'],
    upButtonSelectors: ['button[type="submit"]'],
    downButtonSelectors: ['button[type="submit"]'],
  },
  // Identical selectors to gameball but uses native Android MotionEvent for
  // the Place Bet tap instead of a synthetic .click(). Required for sites that
  // check event.isTrusted and silently drop non-hardware click events:
  //   • cric777.co
  //   • nitinn247.com / allpanelexch9.co (same white-label platform)
  // Set selectorKeys.allPanel = 'gameballAntiBot' for users whose primary
  // sites use this anti-bot protection.
  /*
   * tenexch.com — Bootstrap bet slip inside a `.place-bet` container.
   *
   * The generic profile cannot be reused here. Its button list reaches
   * `button.btn-bet` before anything else matches, and on this slip that is
   * the "+100" quick-stake chip, not Submit: the stake would be filled, then
   * topped up by 100, and no bet placed. The chips, Close, Clear and Submit
   * are all `.btn` siblings in one container, so the side has to be named.
   *
   * Submit carries `disabled` until a stake is entered. The click script
   * clears that before clicking, which is correct here: the attribute
   * reflects an empty amount, and the amount is filled first.
   */
  tenexch: {
    amountSelectors: [
      'input#placebetAmountWeb1',
      '.place-bet input.stakeinput',
      '.place-bet input[placeholder="Amount"]',
    ],
    // Both directions submit through the same button; this slip has no
    // separate back/lay controls once it is open.
    upButtonSelectors: ['.place-bet button.btn-success'],
    downButtonSelectors: ['.place-bet button.btn-success'],
  },

  /*
   * parker789.com — Tailwind app with no ids and no semantic classes, so
   * nothing in the generic profile matches it at all: it would fail to find
   * either element rather than pick a wrong one.
   *
   * Both inputs carry the same `exch-num` class and the odds field comes
   * first in the DOM, so a class match would land on the price. They are
   * told apart by aria-label, with "the exch-num that is not readonly" as a
   * structural fallback should those labels ever be localised: the odds
   * field is readonly and the stake field is not.
   *
   * Cancel and Clear share `button-second`; only Place Bet is
   * `button-brand`, which was checked not to reach either of them. It is
   * disabled until a stake is entered, and the click script clears that
   * before clicking, which is correct since the amount is filled first.
   */
  playsta: {
    // playsta.com - Angular. Unlike sunexch, BOTH inputs in this slip are
    // type="number", so the type alone cannot tell them apart:
    //
    //   .spin       input[placeholder="Rate"]    <- odds, ships disabled
    //   .custom-btn input[placeholder="Custom"]  <- the stake
    //
    // :not([disabled]) is the discriminator, with the container as a second
    // guard. Getting this wrong writes the stake into the odds box, which is
    // exactly the tenexch failure.
    //
    // Nothing may reference _ngcontent-ng-* - Angular build hashes, they
    // change on every release of theirs.
    amountSelectors: [
      '.bet-cont .custom-btn input[type="number"]:not([disabled])',
      '.bet-cont input[placeholder="Custom"]',
      '.bet-input-container .custom-btn input',
    ],
    // One slip, one submit; the side was chosen by tapping the back or lay
    // price to open it. Scoped to .bet-cont, and .btn-bet is specific enough
    // to miss the neighbours: Cancel is a bare button.btn, and the min/max/
    // all-in/clear row is button.prder-price. The stake chips are anchors,
    // not buttons, so they cannot match either.
    upButtonSelectors: ['.bet-cont button.btn-bet'],
    downButtonSelectors: ['.bet-cont button.btn-bet'],
  },

  sunexch: {
    // sunexch.com — Angular. The slip holds two inputs: Odds is type="text"
    // and readonly (min 1.01, max 999.99), Stake is type="number". Matching
    // on the input type keeps them apart even if the row classes shift, and
    // is what stops a repeat of the tenexch bug where an unscoped selector
    // wrote the stake into both fields.
    //
    // "palce-tab-content" is their typo, not ours. Do not correct it.
    //
    // Nothing here may reference the _ngcontent-* attributes in the markup:
    // those are Angular build hashes and change on every one of their
    // deploys, which would silently break the profile.
    amountSelectors: [
      '.palce-tab-content td.bet-stakes input[type="number"]',
      '.palce-tab-content input[type="number"]',
      'form .coupon-table td.bet-stakes input',
    ],
    // One slip, one submit button: the side is already chosen by tapping
    // Back or Lay to open it, same as tenexch. Scoped to the slip because
    // .btn-success is a Bootstrap class and will appear elsewhere; the
    // adjacent Cancel is .btn-danger and must never match.
    upButtonSelectors: ['.palce-tab-content button.btn-success'],
    downButtonSelectors: ['.palce-tab-content button.btn-success'],
  },

  parker789: {
    amountSelectors: [
      'input[aria-label="Stake"]',
      '.input input.exch-num:not([readonly])',
    ],
    upButtonSelectors: ['button.button-brand', 'text:Place Bet'],
    downButtonSelectors: ['button.button-brand', 'text:Place Bet'],
  },

  gameballAntiBot: {
    nativeTap: true,
    amountSelectors: [
      '#stake-input',
      'input[placeholder="Enter amount"]',
      'input#stake',
      'input[id^="stake_"]',
      '.bet-mobile-show input.form-control',
      'input[placeholder="Stack"]',
      '.mv-stakes input.form-control',
      'input.set-stake-form-input',
      'input.betStack-inputInp:not([disabled])',
      '.bet-table input.form-control:not([readonly])',
      'span#stake',
      'input[pbautofocus]',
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
      'input.MuiInputBase-inputAdornedEnd:not(.MuiInputBase-inputAdornedStart)',
      'input#outlined-adornment-weight[placeholder="0"]',
      'input#outlined-adornment-weight',
      '.BetPlacing__stake input.native-input',
      // r777.us has two input.bet-amt (rate + stake); scoped selectors must
      // come before the bare one so the stake input wins as primary target.
      '.mobile-input-plus.float-right input.bet-amt',
      '.mobile-input-plus.float-right input.form-control',
      'input.bet-amt',
      '.place-bet-stake input.form-control',
      'input[placeholder^="Min Stake"]',
      '.bet-amount-box input.form-control',
      'input[name="stake"]',
      'input.stakeinput.w-100',
      'input.stakeinput',
      '.mobile-input-plus.float-right input.form-control',
      '.score-btn input.btn-input',
      'input[placeholder="Stake"]',
    ],
    upButtonSelectors: [
      '.bet-up-btn',
      '.place-bet-btn-box button.btn-success',
      '.place-bet-action-buttons button.btn-success',
      '.place-bet-modal button.btn-primary',
      'button.ready-place-bet-btn',
      'button.BetPlacing__btn--place',
      'button.btn-betplace',
      'button.btn-place-bet',
      'button.place-bet-btn',
      'button.place-bet',
      'input#fancyBet',
      '.placeBetCol input[type="button"]',
      'input[value^="PLACE BET"]',
      'button.btn-po',
      'a#placeBet',
      'button[id^="btnPlaceBet"]',
      '#bet_place_btn',
      'button.btn-send',
      'button.place-btn',
      'button.border-border_color_placeBetBtn',
      'button.dcPlaceBetBtn',
      'button.bs_pb',
      '.bets-btn button[type="submit"]',
      'span.btn-place-bet',
      'button.btn-placebet',
      '.place-bet-btn button.btn-primary',
      '.place-bt-bet',
      'a[ng-click="ctrl.submitBet()"]',
      'button.btn-bet',
      '.w-65.shadow-md.cursor-pointer',
      '.confirmation-buttons button.submit',
      // sam247online.com: submit button is inside .footer wrapper
      '.footer button.submit',
      '.bg-green-600.border-green-700',
      'button.place-but',
      // playinboss.com / playinmatch99.com
      'button.placeBetBtn',
      // tigerbet24.com
      '.bet-input-container button.btn-success',
      // jeetoyaaro.com — Place Bet has class "placebg"; Cancel has "cancelbg"
      'button.placebg',
      'button[type="submit"]',
    ],
    downButtonSelectors: [
      '.bet-down-btn',
      '.place-bet-btn-box button.btn-success',
      '.place-bet-action-buttons button.btn-success',
      '.place-bet-modal button.btn-primary',
      'button.ready-place-bet-btn',
      'button.BetPlacing__btn--place',
      'button.btn-betplace',
      'button.btn-place-bet',
      'button.place-bet-btn',
      'button.place-bet',
      'input#fancyBet',
      '.placeBetCol input[type="button"]',
      'input[value^="PLACE BET"]',
      'button.btn-po',
      'a#placeBet',
      'button[id^="btnPlaceBet"]',
      '#bet_place_cnt',
      'button.btn-send',
      'button.place-btn',
      'button.border-border_color_placeBetBtn',
      'button.dcPlaceBetBtn',
      'button.bs_pb',
      '.bets-btn button[type="submit"]',
      'span.btn-place-bet',
      'button.btn-placebet',
      '.place-bet-btn button.btn-primary',
      '.place-bt-bet',
      'a[ng-click="ctrl.submitBet()"]',
      'button.btn-bet',
      '.w-65.shadow-md.cursor-pointer',
      '.confirmation-buttons button.submit',
      // sam247online.com: submit button is inside .footer wrapper
      '.footer button.submit',
      '.bg-green-600.border-green-700',
      'button.place-but',
      // playinboss.com / playinmatch99.com
      'button.placeBetBtn',
      'button[type="submit"]',
    ],
    amountDisplaySelectors: ['.betslip_stake'],
  },
};
