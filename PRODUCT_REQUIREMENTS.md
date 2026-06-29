# Cricket Game Event App — Product Requirements

## Overview

A real-time cricket game-event broadcasting app. One Admin watches a live match and signals
simple events (Up / Down) to all connected Users. Each User has pre-configured automation
that reacts to the matching signal by auto-filling and submitting a game-point entry on a
saved external site, opened inside the app.

Three roles: **Super Admin**, **Admin**, and **User**.

---

## 1. Admin Flow

Admin's *only* job: watch the match and press a button. No tabs, no other screen.

- After login, Admin sees exactly two buttons:
  - **Up** (Volume Up / signal "1")
  - **Down** (Volume Down / signal "0")
- Pressing either button instantly broadcasts that signal to all connected Users in real time.
- A header icon lets Admin **hide** the screen instantly — it switches to a plain solid-black
  full-screen view with nothing visible at all (no header, no buttons). Tapping anywhere on that
  black screen **shows** the normal screen again. Physical volume-button signal triggering keeps
  working the entire time the screen is hidden.
- Admin does not manage Settings, URLs, or Analytics — those belong to User and Super Admin
  respectively. (Analytics briefly lived under Admin during initial build, then was split out
  into its own Super Admin role per product decision — see §1a.)

**Trigger:** Admin button press → broadcast event (`up` / `down`) → all connected Users.

---

## 1a. Super Admin Flow

Separate login, separate role, two tabs — analytics only:

1. **Users tab** — stat cards (Total Users, Online, Offline) plus the full list of registered
   Admin/User accounts with live online/offline status. From here Super Admin can:
   - **Add a new Admin or User account** (name, username, password, role) — no public self-signup,
     account creation is Super Admin-only.
   - **Activate / deactivate** any Admin or User account via a toggle. An inactive account cannot
     log in (enforced server-side at `/auth/login` and `/auth/refresh` — `status !== 'active'`
     rejects with the same generic "Invalid credentials" error as a wrong password, and any
     outstanding refresh token is revoked immediately on deactivation). Super Admin accounts
     themselves cannot be deactivated through this screen.
   - **Change an account's password** via a key icon per row (min 6 characters). Also revokes
     that account's outstanding refresh token, forcing a fresh login with the new password. Same
     Super-Admin-account exemption as deactivation.
2. **Activity tab** — a merged activity feed: logins, settings changes, URL added/deleted, and
   signal broadcasts.

Super Admin **cannot** trigger Up/Down signals — that stays exclusive to the Admin role, enforced
server-side (`requireRole('ADMIN')` for the signal endpoints/socket events, `requireRole('SUPER_ADMIN')`
for the analytics and user-management endpoints). Two separate concerns, two separate accounts.

---

## 2. User Flow

### 2.1 Navigation

After login, User has three tabs:

1. **Home**
2. **Settings**
3. **Add URL**

### 2.2 Home Tab

- Displays a grid of **Type** tiles (e.g. All Panel, World 777, New World, NOH 555, Lords Exch,
  Radhe Exch, Ten Exch, Lotus, Lotus $, Ice Exch, Ice Exch 2, etc.)
- Tapping a Type tile opens the list of saved URLs under that Type.
- Tapping a URL opens that site inside an in-app WebView.

### 2.3 Settings Tab (global configuration)

- **Default Stake** — default game-point amount (e.g. `50000`)
- **Direction** — `up` or `down` — this is the **match filter**: determines which Admin signal
  this User reacts to. (Only one direction is active at a time.)
- **Game** — currently **"ball" only** (no other option in scope for now)
- **Per-Type Selector Key** — one identifier field per supported Type, e.g.:
  - **All Panel / New World / World 777 share a single combined field** (one row in the UI,
    typically `gameball`) — these three Types were always meant to share one key per the original
    decision below, and Settings now renders them as one input instead of three independent ones.
  - NOH 555 → `gameballNoH777`
  - Radhe Exchange → `gameBallRadheExch`
  - Ice Exchange → `gameBallIceExch`
  - Lotus $ → `gameBallLotusDollar`
  - Lords Exchange → `gameBallLordsExch`
  - (extendable per Type as more site types are added)
  - These keys tell the automation script which element(s) to target on that specific site's
    page, since each site's page structure is different.
- **Save Settings** persists all of the above.

### 2.4 Add URL Tab

- **Type** — dropdown to select which Type this URL belongs to (e.g. `allPanel`)
- **URL** — the external site URL
- **Save URL** — adds it to the Saved URLs list
- **Saved URLs list** — shown below, each entry shows index, Type label, URL, and a **Delete** button

### 2.5 Core Trigger Logic

1. User configures Settings (Default Stake, Direction, Game = ball, per-Type Selector Keys).
2. User adds one or more URLs under Types via Add URL.
3. User opens a saved URL from Home → it loads in the in-app WebView (must be **open and
   loaded in the foreground** — no background/passive triggering).
4. **As soon as the page finishes loading** — independent of any signal — the app auto-fills the
   Default Stake amount into the page using that Type's Selector Key. The field is visibly ready
   before the admin ever broadcasts; nothing is submitted yet.
5. Admin presses Up or Down → signal broadcasts to all Users.
6. On the User's device: if the broadcast signal **matches** the User's configured Direction
   setting, the app automatically clicks the submit/trigger element on the page — no manual tap
   required. The amount is not re-filled at this point; it was already filled in step 4.
7. If the broadcast signal does **not** match the User's Direction, nothing happens (the amount
   stays filled in, but the page is never submitted).

**Scope note:** Auto-trigger only works for the single URL currently open and loaded in the
WebView — not for all saved URLs simultaneously, and not while the app is backgrounded.

---

## 3. Out of Scope (for now)

- "Bat" game option (only "ball" is in scope currently)
- Background/passive triggering when WebView is not open
- Any Admin feature beyond the two signal buttons
- Per-URL overrides of Direction/Stake (Settings are global per User, not per saved URL)

---

## 4. Open Questions / To Confirm

- [x] Should a User be able to set different Direction/Stake per individual saved URL, or is
      one global Direction/Stake per User always correct?
      → **Confirmed: one global Direction/Stake per User. No per-URL override for now.**
- [x] When multiple Types share a tile group (e.g. AllPanel/NewWorld/World777 share `gameball`),
      is the Selector Key always identical across all URLs of that Type, or can it vary per URL?
      → **Decision: fixed per Type in Settings.** Same Selector Key applies to every URL under
      that Type — no per-URL override. Add URL screen stays as-is (Type + URL only).
- [x] What happens if the User has no URL open when Admin broadcasts — is it just a no-op, or
      should there be a missed-event log?
      → **Decision: no-op.** No missed-event log for now — out of scope, can revisit later.

---

## 5. Technical Decisions

- **Automation method:** Injected JavaScript inside the WebView, split into two independent
  scripts (`webview.injectJavaScript(...)`), since these are third-party pages we don't control:
  - **Fill script** — runs once on `onLoadEnd`, regardless of signal. Finds the amount field via
    `document.querySelector(selectorKey)` and sets it. For React-controlled inputs, a plain
    `el.value = x` assignment is silently ignored by React's own state (React patches the native
    value setter to track changes) — the script calls the **native** `HTMLInputElement` prototype
    setter directly before dispatching the `input`/`change` events, so React's state actually
    picks up the new value instead of just the DOM looking filled.
  - **Click script** — runs only on a matching signal. Finds and clicks the submit/confirm
    element. Does not touch the amount field — it relies on the fill script having already run.
  - Each Selector Key (e.g. `gameball`) maps to **lists of fallback selectors**, not single
    strings — the script tries each one in order and uses whichever matches the page that's
    actually open. This lets one key cover multiple, structurally different site DOMs under the
    same Type (e.g. real allPanel sites alongside a test target) without the User needing to
    switch keys depending on which saved URL they opened.
- **Auto-submit scope:** Fill happens immediately on page load; submit/confirm only happens on a
  matching signal, with no manual tap required from the User. (Risk: if a Selector Key is wrong or
  the site's page structure changes, it could fill or submit against the wrong element — worth
  testing each Type's selector carefully before relying on it live.)
- **User account creation:** Admin/manual only — no public self-signup screen. Users are created
  via the seed script or an admin-only creation flow, same approach as the two test accounts
  created earlier. The Login screen only authenticates existing accounts.
- **Real-site selector coverage:** the `gameball` key's fallback list has been verified against
  14+ real betting-exchange sites (read-only DOM inspection, never an actual bet submitted during
  verification) — most turned out to share a small number of common white-label templates, so one
  fallback list covers many domains at once. If a covered site's frontend changes later, that
  specific site's automation can silently stop working (no crash, just no auto-fill/click) until
  its selectors are re-verified and updated in `selectorProfiles.ts`.

---

## 6. Production Deployment

- **Backend** is deployed and live (Hostinger Node.js hosting) — the mobile app's `serverUrl`
  points at it directly, no LAN IP or same-WiFi requirement for testing.
- `app.set('trust proxy', 1)` is required for correct rate-limiting behind Hostinger's reverse
  proxy (it sets `X-Forwarded-For`, which `express-rate-limit` rejects without this).
  Global `uncaughtException`/`unhandledRejection` handlers log the real error before exiting, so
  any future crash leaves a clear cause in the logs instead of disappearing silently.
- **Mobile app** is built as a standalone Android APK via EAS Build (`eas.json` has `production`
  and `apk` profiles) — distributable directly to test devices without the Play Store. Display
  name is **"Cricket Game"** (internal slug/package/bundle id unchanged).
- The app icon is a flat cricket bat + ball glyph in the app's existing brand colors (replacing an
  earlier placeholder that was a blank image).
