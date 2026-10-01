# UnityHub — Product Requirements

## Overview

A real-time cricket game-event broadcasting platform. One Admin watches a live match and signals
simple events (Up / Down) to all connected Users. Each User has pre-configured automation that
reacts to the matching signal by auto-filling and submitting a bet entry on saved external sites.

Automation runs in two modes:
- **Mobile app** — in-app WebView with injected JavaScript (original flow)
- **Chrome Extension** — background service worker + injected watcher script (new, primary flow)

Four roles: **Super Admin**, **Admin**, **Manager**, **User**.

---

## 1. Admin Flow

Admin's only job: watch the match and press a button. No tabs, no other screen.

- After login, Admin sees exactly two buttons: **Up** and **Down**
- Pressing either button instantly broadcasts that signal to all connected Users via Socket.io
- A header icon lets Admin **hide** the screen instantly — switches to a plain solid-black
  full-screen view. Tapping anywhere on that black screen shows the normal screen again.
  Physical volume-button signal triggering keeps working the entire time the screen is hidden.
- Admin does not manage Settings, URLs, or Analytics.

**Trigger:** Admin button press → broadcast event (`up` / `down`) → all connected Users.

---

## 2. Super Admin Flow

Separate login, separate role, three tabs:

1. **Users tab** — stat cards (Total, Online, Offline) plus the full list of registered
   Admin / Manager / User accounts with live online/offline status. From here Super Admin can:
   - **Add a new account** — name, username, password, role (Admin / Manager / User)
   - **Activate / deactivate** any account via a toggle (inactive accounts cannot log in;
     outstanding refresh tokens are revoked immediately)
   - **Change an account's password** via a key icon per row (min 6 characters; forces
     re-login with the new password)
   - Super Admin accounts cannot be deactivated or have passwords changed through this screen

2. **Activity tab** — merged feed: logins, settings changes, URL added/updated/deleted,
   signal broadcasts, bet results

3. **Bet Stats tab** — per-user summary of total bets, wins, losses, stakes

Super Admin cannot trigger Up/Down signals — enforced server-side (`requireRole('ADMIN')`
for signal endpoints). Two separate concerns, two separate accounts.

---

## 3. Manager Flow

Read-only live dashboard — no signal control, no account management.

- After login, Manager sees only **online (logged-in) User accounts** (not Admins/Super Admins)
- Each user card shows:
  - Green online dot + name + @username
  - **Total site count** (how many URLs saved)
  - **Active sites** (which sites are currently toggled ON in the Chrome Extension) shown as
    green chips — e.g. `bxawscf.sky-exchange.com`, `peach777.com`
  - "No site active" if no site is currently toggled ON
- Header shows live `X users online` count
- Auto-refreshes every 10 seconds
- Logout button

**Active site sync:** When the extension popup opens, it calls `PUT /api/users/me/active-sites`
with the full list of currently-toggled-ON URLs. On each toggle change, it calls
`PATCH /api/users/me/active-site` with `{ url, active }`. The backend stores `activeSiteUrls[]`
on the User document. Manager reads this in real time.

---

## 4. User Flow (Mobile App)

### 4.1 Navigation

After login, User has three tabs: **Home**, **Settings**, **Add URL**

### 4.2 Home Tab

- Grid of Type tiles (All Panel, Lords Exchange, etc.)
- Tapping a Type tile → list of saved URLs under that Type
- Tapping a URL → opens that site in an in-app WebView

### 4.3 Settings Tab

- **Default Stake** — default bet amount
- **Direction** — `up` or `down` — which Admin signal this User reacts to
- **Game** — `ball` only (no other option in scope)
- **Per-Type Selector Key** — one identifier per Type, tells automation which DOM elements
  to target (each site has a different page structure):
  - All Panel / New World / World 777 → shared `gameball` key
  - Lords Exchange → `gameBallLordsExch`
  - (extendable per Type)

### 4.4 Add URL Tab

- Type dropdown + URL input + Save
- Saved URLs list with Delete per entry

### 4.5 Core Trigger Logic (WebView)

1. User configures Settings and adds URLs
2. User opens a saved URL from Home → loads in WebView
3. On page load: app auto-fills Default Stake using the Type's selector key
4. Admin presses Up or Down → signal broadcasts to all Users
5. If signal matches User's Direction → app clicks the submit element automatically
6. If signal does not match → no action (amount stays filled)

Scope: auto-trigger works only for the URL currently open in the foreground WebView.

---

## 5. Chrome Extension Flow

The Chrome Extension is the **primary automation interface** for Users. It replaces the need
to keep the mobile app's WebView open and allows automation across multiple tabs simultaneously.

### 5.1 Architecture

- **Manifest V3** service worker (`background.js`)
- **Popup UI** (`popup.html` / `popup.ts`) — login, site list, settings, logs, add URL
- **Content script** (`content.js`) — keepAlive ping to background
- Socket.io connection in the service worker, authenticated via JWT
- Watcher injected into betting site tabs via `chrome.scripting.executeScript` (`world: MAIN`)
  so it can access the site's own JavaScript (React state, jQuery, etc.)

### 5.2 Extension Popup

**Login view:**
- Username + password → `POST /api/auth/login`
- On success: token, userId, username, role stored in `chrome.storage.local`
- Logs: `Logged in as {username}` (ok)

**Main view (Sites tab):**
- Fetches URLs from `GET /api/urls`, merges with local `siteConfigs` (preserves toggle state)
- Each site row: toggle ON/OFF + hostname label (clickable — opens site in new tab) + **copy button (⧉)** + stake input
- **Toggle ON:**
  - Saves active=true to `siteConfigs`
  - Calls `PATCH /api/users/me/active-site { url, active: true }` — syncs to backend
  - Sends `INJECT_WATCHER` message to background service worker
  - Logs: `Site {hostname} activated (stake: X)`
- **Toggle OFF:**
  - Saves active=false
  - Calls `PATCH /api/users/me/active-site { url, active: false }`
  - Logs: `Site {hostname} deactivated`
- **Copy button (⧉):** toggles `copyEnabled` on a site — marks it as a copy-bet mirror target.
  Any click detected on another active site is replicated to all `copyEnabled` sites.
  Logs: `Copy-bet enabled/disabled: {hostname}`
- **On popup open:** calls `PUT /api/users/me/active-sites` with all currently-active URLs
  (full sync so backend always reflects current state even after browser restart)
- Stake input change: updates `siteConfigs`, re-sends `INJECT_WATCHER` if site is active
  Logs: `Stake updated: {hostname} → ₹X`
- `Toggle sites active before signal fires.` hint shown below site list

**Settings tab:**
- Default Stake, Direction (Up/Down), per-Type Selector Keys
- Save persists to `chrome.storage.local` and `PATCH /api/settings`

**Add URL tab:**
- Type dropdown + URL input → `POST /api/urls`
- Refreshes site list on success

**Logs section (bottom of popup):**
- Shows last 50 events in reverse-chronological order (green = ok, white = info, red = error)
- Events: socket connect/disconnect, site activated/deactivated, stake changes, login/logout
- Clear button
- Stored in `chrome.storage.local` — persists across popup open/close

**Logout:**
- Logs: `Logged out`
- Clears `chrome.storage.local` (auth, siteConfigs, userSettings, logs)

### 5.3 Background Service Worker

- Connects to Socket.io server with JWT on startup
- Listens for `signal_received` event: `{ signal: 'up' | 'down' }`
- On signal received:
  - Reads `siteConfigs` and `userSettings` from storage
  - Filters to active sites that match user's Direction
  - For each matching active site: finds the tab with that URL open, runs the watcher injection
- On `INJECT_WATCHER` message from popup:
  - Clears any existing watcher interval (`window.__cricketExtWatcherInterval`)
  - Starts a new 1-second polling loop on the target tab
  - Loop fills the stake field, then waits for a matching signal to click the bet button

### 5.4 Copy-Bet Engine (Bidirectional Bet Mirroring)

The extension can mirror a user's manual click on one betting site to one or more other open
betting sites automatically. This works independently of the Admin signal flow.

**How it works:**

1. User manually clicks an odds cell on any open betting site (source tab)
2. The content script detects the click and parses it into `{ name, side, odds }`
3. An `ODDS_CLICKED` message is sent to the service worker
4. The service worker finds all `copyEnabled + active` sites (excluding the source)
5. For each copy target, `findMarketOddsTarget` runs on that tab to locate the matching button
6. A CDP `Input.dispatchMouseEvent` trusted click is dispatched on the matched button

**Source detection (content.ts):**

- Listens for `click` events on all pages (`<all_urls>`)
- Two parsers: **tableParser** (sites using `<table><tr><td>`) and **divParser** (div/button sites)
- Both parsers extract `{ name, side: BACK|LAY, odds }` from the clicked element
- Handles numbered class variants: `back1`/`back2`/`back3`/`lay1`/`lay2`/`lay3`
  (used by Match Odds 3-column price display on sites like royaleexch.com)
- Filters bet-slip false positives: `<button>` elements without a betting class on themselves
  or their immediate parent are skipped (prevents "Place Bet" triggering a copy-bet)
- Action word filter: market names matching `place`, `submit`, `confirm`, `cancel` etc. are
  discarded both in content.ts and as a final guard in the service worker

**Destination matching (findMarketOddsTarget — runs in MAIN world via executeScript):**

- Scans all elements matching `[class*="back"],[class*="lay"],[class*="yes"],[class*="no"]`
- Filters via `isBetBtn`: must have a betting class token AND numeric odds; headers excluded
- `getSide`: maps `back`/`yes`/`back1`/`back2`/`back3` → BACK; `lay`/`no`/`lay1`… → LAY
- `extractName`: walks up from the button, tries dedicated name selectors first
  (`.market-nation-name`, `.nation-name`, `.runner-name`, `.selection-name`) then falls back
  to token-based text walking (excludes text inside back/lay subtrees and `<small>` nodes)
- Scores each candidate: **name 70% + side 20% + odds 10%**
  - Name similarity: Sørensen–Dice coefficient on bigrams
  - Odds similarity: `1 − |a−b| / max(a,b)`
  - Minimum threshold to click: **90%**

**Match-title decomposition (`v`-split):**

Sites display runner names differently — some show the full match title
("West Indies v Pakistan") while others show the individual runner name ("West Indies").
To handle both directions:
- If the **source name** looks like `"A v B"`, it is split into components.
  Each component is scored against the candidate; the best score is used.
- If the **candidate name** looks like `"A v B"`, the source name is scored against
  each component; again the best is used.
- This means both "West Indies" and "Pakistan" reach 100% name similarity when the
  source is "West Indies v Pakistan". Odds then break the tie.

**Click dispatch:**

- After a match is found, the target element is scrolled into view and marked with
  `data-cext="1"` (for debug inspection)
- Center viewport coordinates are computed from `getBoundingClientRect()`
- `chrome.debugger` CDP `Input.dispatchMouseEvent` is used for `pointerdown`, `mousedown`,
  `mouseup`, `click` in sequence, producing `isTrusted = true` events that Angular/React zones respond to
- If CDP fails, falls back to Angular zone click: `getAllAngularTestabilities()._ngZone.run(() => el.click())`

**Loop prevention:**

- When a copy-bet click is injected into a tab, that tab's ID is added to `copyBetInFlight` (10s TTL)
- The `ODDS_CLICKED` handler ignores messages from tabs currently in `copyBetInFlight`
- When the Admin signal fires a Place Bet click, those tabs are also added to `copyBetInFlight` (15s TTL)

**Broadcast log entries (visible in popup):**
- `SOURCE | {name} | {side} | odds={x}` — click detected on source tab
- `Copy-bet: mirroring → {hostname}` — injection scheduled
- `MATCH | "{runner}" {side} odds={x} score={n}%` — button found and clicked
- `NO MATCH | "{name}" | best="{runner}" {n}%` — no candidate reached 90%
- `[TGT] tag=… cls="…"` — exact element that was clicked (for debugging)
- `SKIP slip-btn: "{name}"` — false-positive bet-slip button filtered

### 5.5 Watcher Injection (per tab)

- Polls every 1 second for the stake input using an ordered selector list
- Fills using native HTMLInputElement prototype setter + `input`/`change` events
  (same technique as mobile WebView to work with React-controlled inputs)
- jQuery `trigger('change')` also dispatched for jQuery-based sites
- On matching signal: clicks the Place Bet / confirm button
- **Decimal-step guard:** skips any input with `step < 1` (e.g. Rate/Odds fields with
  `step="0.01"`) to avoid overwriting the wrong field on sites with multiple numeric inputs

### 5.6 Site-Specific Selector Profiles

Each URL type maps to a selector profile defining which DOM elements to target:

| Profile | Used for |
|---|---|
| `gameball` | allPanel, newWorld, world777 and most white-label sites |
| `gameballAntiBot` | sites with anti-bot protections requiring trusted click events |
| `gameBallLordsExch` | lordsx.com (Lords Exchange) |

- Amount selectors are ordered from most-specific to least-specific to avoid hitting the wrong
  field (e.g. r777.us has both a Rate input `step="0.01"` and a Stake input `type="number"` —
  specific selectors must come first)
- Button selectors similarly ordered: `span.btn-place-bet.btn-green` before generic
  `span.btn-place-bet` to avoid clicking quickpick buttons on r777.us

### 5.7 Known Verified Sites

Signal automation (stake fill + bet button) verified on:
- allPanel white-label sites (gameball profile)
- r777.us — two-input betslip, specific selector ordering required
- lordsx.com (Lords Exchange) — `data-variant="secondary"` button, custom profile
- sam247online.com, bxawscf.sky-exchange.com, peach777.com, skybet365.live, and others

Copy-bet mirroring additionally verified on:
- **nitinn247.com → royaleexch.com** — Fancy, Bookmaker, and Match Odds markets
- **royaleexch.com → nitinn247.com** — bidirectional; Match Odds uses `back1`/`lay1` classes
- Match Odds runner disambiguation works for both same-name-format and cross-format sites
  (runner name ↔ full match title)

---

## 6. Authentication & Security

- **Single device login:** each user can only be logged in on one device at a time.
  A random `activeSessionId` is set on login and validated on every authenticated request.
  A new login clears the previous session, forcing the old device out.
- JWT access tokens (short-lived) + refresh tokens (hashed in DB)
- Inactive accounts rejected at `/auth/login` and `/auth/refresh`
- Role-based middleware: `requireRole(...)` enforced server-side on all sensitive endpoints
- Rate limiting on all `/api` routes (100 req / 15 min window)

---

## 7. Backend

- **Stack:** Node.js + Express + TypeScript + MongoDB (Mongoose) + Socket.io
- **Hosting:** EC2 (Ubuntu 22.04) + Nginx reverse proxy + PM2 process manager
- **Deploy flow:** push to GitHub → SSH to server → `bash deploy/deploy.sh`
  (git pull → npm install → npm build → pm2 restart)
- **Key endpoints:**
  - `POST /api/auth/login` / `/api/auth/refresh` / `/api/auth/logout`
  - `GET/POST/PATCH/DELETE /api/urls`
  - `GET/PATCH /api/settings`
  - `POST /api/signals` (Admin only)
  - `GET /api/admin/users` + user management (Super Admin only)
  - `GET /api/admin/logs` / `/api/admin/bet-stats` (Super Admin only)
  - `GET /api/manager/dashboard` (Manager only — online users + active sites)
  - `PATCH /api/users/me/active-site` — toggle one site active/inactive
  - `PUT /api/users/me/active-sites` — bulk sync full active list (called on popup open)

---

## 8. Future: AI Signal Generation

Planned next phase — replacing manual Admin button presses with AI-generated signals:

- **Phase 1 (Rule-based):** Poll live cricket API (e.g. CricAPI) every 5-10s.
  Apply logic rules (wicket fell → DOWN, boundaries → UP, run-rate pressure → DOWN).
  Auto-emit signal through existing Socket.io pipeline. Fast to build, free, deterministic.

- **Phase 2 (LLM-based):** Feed live match state as text to Claude API.
  Claude responds with UP/DOWN + reasoning. More nuanced, ~$0.001/signal.

The existing signal infrastructure (socket emit → extension watcher → bet) stays unchanged —
only the signal source changes from human Admin to AI.

---

## 9. Out of Scope (for now)

- "Bat" game option (only "ball" in scope)
- Background/passive triggering in mobile WebView when not in foreground
- Per-URL overrides of Direction/Stake (Settings are global per User)
- AI signal generation (planned next phase)
- Chrome Extension distribution via Chrome Web Store (currently loaded unpacked)
