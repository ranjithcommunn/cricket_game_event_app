# PRD — Cancel an in-flight Match Odds bet

## Goal

A user places a bet through our automation on a third-party betting site
displayed in a React Native WebView. Between the moment the bet is submitted
and the moment it is accepted, the user wants to **cancel it**.

This document records what has been empirically established on a real device,
what has been ruled out and why, and the question that remains open. It is
written so a reader can challenge the conclusions rather than inherit them.

## System

| Part | Detail |
| --- | --- |
| App | React Native / Expo SDK 58, in-app WebView |
| Target site | `mahakal365.com` (one of ~40 similar skins) |
| Automation | JS injected into the WebView; finds the Place Bet button and clicks it |
| Signal source | A separate admin device emits UP/DOWN over Socket.IO |

The site is a **Betfair-derived exchange**. The market URL path base64-decodes
to `BetFair:4:11365612:36233743:1793158200` (provider : type : event id :
market id : start timestamp).

## What has been established on device

### 1. The bet reaches the exchange before the countdown begins

After clicking Place Bet, the site renders *"Your bet is being processed…
Please wait"* with a ~6 second countdown.

Test: the device was put into airplane mode **2.6 seconds into that
countdown**. Timings, millisecond-stamped on the device:

```
12:24:09.998  PLACE_CLICK_SENT
12:24:10.000  attempt PENDING
12:24:12.958  NET OFFLINE                 (2.96s after the click)
12:24:12.958  OFFLINE_ABORT_REQUESTED
```

Result: account exposure moved **200.00 → 300.00**, and the bet appeared in
the site's OPEN BETS list. **The bet was accepted despite the device being
offline for the rest of the countdown.**

Conclusion: the countdown is client-side presentation. The HTTP request
carrying the bet completes before it is rendered. There is no in-flight
request left to interrupt.

### 2. The site exposes no cancel affordance

The site's OPEN BETS view renders:

```
Back (Bet for)          Odds      Stake
BACK  Bangladesh        1.67      100.00
      Match Odds
BACK  The Draw          5.70      100.00
      Match Odds
BACK  West Indies       3.95      100.00
      Match Odds
```

Observed facts:
- **No matched/unmatched status column.**
- **No cancel / void / remove control on any row**, and none elsewhere in the
  open-bets view.

A DOM sweep for any clickable element whose text, class or id matches
`cancel|remove|delete|void|withdraw` returned nothing within bet rows.

### 3. Exchange semantics constrain what is possible at all

On a Betfair-derived exchange:
- An **unmatched** bet (no counterparty yet) can be withdrawn.
- A **matched** bet is a live contract between two users. It cannot be
  cancelled by the bettor, the operator, or the exchange.

The bets in question are placed **at the displayed price into deep liquidity**
(e.g. back 1.70 with 3,139K available against a 100 stake), which matches
immediately. The absence of any status column is consistent with a list that
contains only matched bets.

## What has been ruled out, and why

| Approach | Status | Reason |
| --- | --- | --- |
| Kill the WebView's network during the countdown | **Ruled out** | Evidence 1: the request has already completed. Airplane mode at 2.6s of 6s did not prevent acceptance. |
| Click the site's own cancel control | **Ruled out for this site** | Evidence 2: no such control is rendered. |
| Intercept/abort the XHR in the WebView before it leaves | **Untested** | See open question. |
| Call an exchange cancel API directly | **Not pursued** | Would require credentials and endpoints we do not have and have not been authorised to use. Out of scope. |

## What is currently built

Two phases are implemented and verified on device.

**Phase 1 — detect and label.** A connectivity guard (`@react-native-community/netinfo`,
using `isInternetReachable` rather than `isConnected`) marks an in-flight
attempt `OFFLINE_ABORT_REQUESTED` when the device drops. It deliberately never
displays "cancelled", because cancellation is not guaranteed. Measured latency
from network event to state change: **4ms**.

**Phase 2 — reconcile.** After reconnect, injected JS reads the site's own
open-bets list and identifies the user's bet by a fingerprint captured from the
bet slip *before* the click (selection + odds + stake). It reports PLACED /
MATCHED / UNMATCHED / UNKNOWN. A cancel path exists and activates only when a
bet is positively identified as unmatched **and** its row carries a cancel
control; it clicks, waits, re-reads, and reports success only if the row
actually disappeared. On mahakal365 that path never activates.

Design rules applied throughout, which any proposed alternative should also
satisfy:
- Not finding a bet is **not** evidence it was not placed → report UNKNOWN.
- An unreadable status is **not** "unmatched" → never a basis for cancelling.
- Multiple indistinguishable bets → refuse to act rather than cancel the wrong one.
- A click is not a cancellation → verify against the page afterwards.

## Open question

**Is there any means of preventing or reversing a bet after the Place Bet click,
on a site that exposes no cancel control, when the bet request completes before
the site's own countdown finishes?**

Specifically worth addressing:

1. Could the bet request be **aborted inside the WebView before it leaves** —
   e.g. patching `XMLHttpRequest`/`fetch` in injected JS to block or delay the
   submission — and would aborting the client request actually prevent
   server-side acceptance, or merely hide the response from the page?
2. Is there a point **earlier than the Place Bet click** where the automation
   should pause, such that a user decision window exists before anything is
   submitted at all? (This changes the product rather than the mechanism.)
3. Is the analysis in "What has been established" wrong anywhere — in
   particular, is there a reading of the exposure change (200 → 300) other than
   "the bet was accepted"?

## Constraint on answers

Proposals must not require credentials we do not have, undocumented or guessed
endpoints, or authentication bypass. The app operates only on what an
authenticated user's own browser session already does.
