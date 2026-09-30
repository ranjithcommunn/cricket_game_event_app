# Technical Design Document (TDD)

Status: **DRAFT — awaiting architecture approval. No implementation yet.**
Based on: [PRODUCT_REQUIREMENTS.md](./PRODUCT_REQUIREMENTS.md)

---

## 1. Architecture Overview

```
                         ┌─────────────────────────┐
                         │   MongoDB Atlas          │
                         │   (User, SavedUrl)       │
                         └───────────▲─────────────┘
                                     │ Mongoose
                         ┌───────────┴─────────────┐
                         │   Backend (Node.js)       │
                         │   Express REST API        │
                         │   Socket.IO server         │
                         └──────┬─────────────┬──────┘
                    REST (HTTP) │             │ WebSocket
              ┌──────────────────┘             └──────────────────┐
              ▼                                                    ▼
   ┌─────────────────────┐                              ┌─────────────────────┐
   │   Admin Mobile App    │   adminEvent (up/down)     │   User Mobile App     │
   │   - Login              │ ───────────────────────▶  │   - Login              │
   │   - Up / Down buttons  │   (via socket, broadcast)  │   - Home (Types)       │
   └─────────────────────┘                              │   - Settings           │
                                                          │   - Add URL            │
                                                          │   - WebView screen     │
                                                          └──────────┬──────────┘
                                                                     │ injectJavaScript
                                                                     ▼
                                                          ┌─────────────────────┐
                                                          │  3rd-party site       │
                                                          │  (opened in WebView)  │
                                                          └─────────────────────┘
```

**Components:**
- **Backend**: single Node process running Express (REST) + Socket.IO (real-time) sharing one HTTP server (matches current `server.js` pattern).
- **Admin App**: thin — login + two buttons. No other screen in scope (per PRD §1).
- **User App**: Home / Settings / Add URL tabs + a WebView screen for the currently opened site.
- **Database**: MongoDB Atlas, accessed via Mongoose.
- **Third-party sites**: not under our control — automation happens client-side only, via JS injected into the WebView. Backend never talks to these sites directly.

---

## 2. Database ER Diagram

```mermaid
erDiagram
    USER {
        ObjectId _id
        string username
        string password
        string email
        string fullName
        string userType "user | admin"
        date createdAt
        date lastActive
    }

    USER_SETTINGS {
        ObjectId userId FK "1:1 with User"
        number defaultStake
        string direction "up | down"
        string game "ball (only option for now)"
        map selectorKeys "Type key -> Selector Key string"
    }

    SAVED_URL {
        ObjectId _id
        ObjectId userId FK
        string type "allPanel, world777, noh555, ..."
        string url
        date createdAt
    }

    USER ||--|| USER_SETTINGS : "has one"
    USER ||--o{ SAVED_URL : "has many"
```

**Notes / changes vs. current schema:**
- `USER_SETTINGS` is proposed as a sub-document **embedded inside `User.settings`** (1:1, no separate collection/round-trip needed) — replaces the current `settings` sub-schema fields (`defaultBetAmount`, `defaultMarket`, `autoApply`, `maxBetPerEvent`, `dailyLimit`), which are **out of scope** for the new flow and will be removed.
- `SAVED_URL` is a **new collection**, replacing `User.websiteConfigs` (which stored raw CSS selectors per site per user). Saved URLs now only store `type` + `url`; the actual automation selectors move to an app-side **Selector Profile Registry** (see §5) keyed by the `selectorKeys` value chosen in Settings.
- **`Session` model is now orphaned** by the PRD (Admin no longer creates/manages sessions — Admin only broadcasts up/down). Recommend marking it **legacy/unused** rather than deleting yet, in case match-session tracking is wanted later.

---

## 3. API Architecture

All endpoints prefixed `/api`. Auth via `Authorization: Bearer <JWT>` header unless noted.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/login` | none | Authenticate, returns JWT + user |
| POST | `/auth/verify` | JWT | Verify token still valid, returns user |
| ~~POST~~ | ~~`/auth/register`~~ | — | **Not exposed in app nav.** Kept only for the admin/seed-script path to create accounts (per PRD §5 decision: admin/manual creation only). |
| GET | `/user/settings` | JWT (user) | Fetch current user's settings (defaultStake, direction, game, selectorKeys) |
| PUT | `/user/settings` | JWT (user) | Save/update settings |
| GET | `/user/urls` | JWT (user) | List saved URLs for current user |
| POST | `/user/urls` | JWT (user) | Add a saved URL `{ type, url }` |
| DELETE | `/user/urls/:id` | JWT (user) | Delete a saved URL (must belong to requester) |
| POST | `/admin/trigger` | JWT (admin) | REST fallback to broadcast an up/down signal *(already implemented)* |
| GET | `/admin/users`, `/admin/sessions`, etc. | JWT (admin) | **Existing, now out of scope per PRD** — admin UI won't call these; recommend leaving routes in place but unused, or removing once confirmed unneeded. |

**Validation rules to enforce server-side:**
- `type` on `/user/urls` POST must be one of the fixed Type-registry keys.
- `url` must be a well-formed `https://` URL (reject `javascript:`/`data:` schemes — see §6 Security).
- `direction` must be `up`/`down`; `game` must currently be `ball` only.

---

## 4. Socket.IO Event Flow

```mermaid
sequenceDiagram
    participant A as Admin App
    participant S as Backend (Socket.IO)
    participant U as User App (1..N)

    A->>S: connect + emit "authenticate" {userId, token, userType: admin}
    S-->>A: "authenticated" {status: success}

    U->>S: connect + emit "authenticate" {userId, token, userType: user}
    S-->>U: "authenticated" {status: success}

    A->>S: emit "adminEvent" {event: "up"|"down", timestamp, jwtToken}
    S->>S: verify JWT, require userType === admin
    alt invalid / not admin
        S-->>A: "adminEventError" {message: "Unauthorized"}
    else valid
        S-->>A: "adminEventSuccess"
        S->>U: broadcast "gameEvent" {event, timestamp}  (to ALL connected users)
    end

    U->>U: on "gameEvent": compare event to local Settings.direction
    alt matches AND a saved URL's WebView is open + loaded
        U->>U: injectJavaScript(profile for type) into active WebView
    else no match, or no WebView open
        U->>U: no-op (per PRD §4 decision)
    end
```

**Key design points:**
- Matching logic (`event === user.settings.direction`) happens **entirely client-side** on each user's device — server just broadcasts to everyone, it does not pre-filter per user. Simpler server, and settings can change instantly without a reconnect.
- Recommend renaming the broadcast event from the current `betEvent` → **`gameEvent`** (and `adminEvent`/`adminEventSuccess`/`adminEventError` stay as-is) to match the game-not-betting framing throughout the codebase.
- Socket auth currently happens via a manual `authenticate` event after connect (existing pattern) — recommend hardening this with a Socket.IO `io.use()` middleware that verifies the JWT **before** allowing the connection to complete, instead of trusting the client-sent `userType` post-connect (see §6 Security).

---

## 5. WebView Automation Architecture

### 5.1 Selector Profile Registry (new, app-side, developer-maintained)

Each Type's *actual* DOM automation detail (which is fragile, site-specific, and not meant to be user-edited) lives in a **hardcoded registry inside the mobile app**, keyed by the `selectorKeys` string the user configures in Settings:

```
SelectorProfileRegistry = {
  "gameball": {
     amountSelector: "<css selector for amount input>",
     upButtonSelector: "<css selector for the 'up' submit button>",
     downButtonSelector: "<css selector for the 'down' submit button>",
  },
  "gameballNoH777": { ... },
  "gameBallRadheExch": { ... },
  "gameBallIceExch": { ... },
  "gameBallLotusDollar": { ... },
  ...
}
```

This directly replaces the old `User.websiteConfigs[]` design (which stored 4 raw selector strings per site, per user, hand-entered) — the registry is now centralized and developer-maintained per Type, while the **Settings screen only lets the user pick which registry key applies** (matches your screenshots exactly — the values entered there are identifiers like `gameball`, not raw CSS).

### 5.2 Active WebView Tracking (new)

A small React context, e.g. `ActiveWebViewContext`, tracks:
- `activeType` — the Type of the currently open/loaded WebView (or `null` if none open)
- `webviewRef` — ref to the currently mounted `<WebView>` so injection can target it directly

Set when the WebView screen mounts and finishes loading (`onLoadEnd`); cleared on unmount/navigate-away. This is what makes the PRD's "must be open and loaded in foreground" rule enforceable — if `activeType` is `null` when a `gameEvent` arrives, it's a no-op.

### 5.3 Trigger sequence (client-side, on matching `gameEvent`)

1. Read `activeType` + `webviewRef` from context. If either missing → no-op.
2. Look up `SelectorProfileRegistry[userSettings.selectorKeys[activeType]]`. If missing → no-op (log a warning, don't crash).
3. Build an injection script (pseudocode, not final code):
   ```
   (function() {
     var amountEl = document.querySelector(AMOUNT_SELECTOR);
     if (amountEl) {
       amountEl.value = STAKE_AMOUNT;
       amountEl.dispatchEvent(new Event('input', { bubbles: true }));
     }
     var btn = document.querySelector(DIRECTION === 'up' ? UP_BUTTON_SELECTOR : DOWN_BUTTON_SELECTOR);
     if (btn) btn.click();
   })();
   ```
4. Call `webviewRef.current.injectJavaScript(script)`.
5. No confirmation UI — fully automatic per PRD §5 decision. (Recommend a lightweight toast/log of "triggered on `<type>`" for the user's own visibility, without blocking.)

### 5.4 Reliability notes (flag for later, not blocking approval)
- Selectors will break if the third-party site changes its markup — no way to detect this automatically; recommend a manual "test trigger" button on the WebView screen during setup, so the user can verify a profile works before relying on it live.
- `injectJavaScript` timing: must only fire after `onLoadEnd`, otherwise the page may not have the target elements yet.

---

## 6. Security Design

- **JWT auth** everywhere: REST via `Authorization: Bearer`, sockets via a `io.use()` handshake-time verification (recommended hardening — currently verified post-connect via a custom `authenticate` event, which trusts client-sent `userType` until then).
- **Admin actions** (the `/admin/trigger` REST route and `adminEvent` socket event) require the decoded JWT's `userType === 'admin'` — already implemented this way (no shared secret anymore).
- **No public signup** — `/auth/register` stays unlisted in the app; accounts created via seed script or an internal admin-only step only.
- **URL validation on save** — enforce `https://` scheme only; reject `javascript:`, `data:`, `file:` etc. to avoid the saved-URL field being used as an injection vector into the WebView host app.
- **Secrets hygiene** — `backend/.env` currently has placeholder values (`JWT_SECRET`, `ADMIN_TOKEN` no longer used) and a real MongoDB credential committed to a file; confirm `.env` is in `.gitignore` and rotate the DB password before any public repo push.
- **Rate limiting** — existing global limiter (100 req / 15 min) stays; recommend a tighter limiter specifically on `/admin/trigger` so a compromised admin token can't be used to spam.
- **CORS** — currently `origin: "*"`; fine for a mobile-only client (no browser CORS enforcement applies to native apps), but tighten if a web admin panel is ever added.
- **WebView** — no `allowFileAccess`/`allowUniversalAccessFromFileURLs`, keep JS injection scoped to first-party-initiated `injectJavaScript` calls only (not `onMessage` from the page back to the app, which isn't needed here).

---

## 7. Folder Structure

### Backend

```
backend/
  src/
    config/
      db.js                  # mongoose connection (extracted from server.js)
    middleware/
      auth.js                 # existing JWT verify middleware
      adminAuth.js             # extracted admin-only check (used by REST + reused logic for sockets)
    models/
      User.js                  # settings sub-schema revised (§2)
      SavedUrl.js               # NEW
      Session.js                # kept, marked legacy/unused
    routes/
      auth.js
      admin.js
      userSettings.js            # NEW
      savedUrls.js                # NEW
      session.js                   # kept, legacy
    sockets/
      index.js                      # NEW — socket.io setup + io.use() auth middleware
      adminEvents.js                  # NEW — adminEvent handler
    server.js                          # slimmed down, wires the above together
  seed.js
  .env
```

### Mobile App

```
mobile-app/
  src/
    config/
      types.js                 # NEW — fixed Type registry (key, label, color/icon for Home tiles)
      selectorProfiles.js        # NEW — Selector Profile Registry (§5.1)
    context/
      AuthContext.js
      SocketContext.js            # event rename betEvent -> gameEvent
      ActiveWebViewContext.js       # NEW (§5.2)
    screens/
      LoginScreen.js
      admin/
        AdminDashboard.js            # slimmed to just Up/Down buttons per PRD §1
      user/
        HomeScreen.js                  # NEW — Type tiles grid
        TypeUrlListScreen.js             # NEW — saved URLs for a selected Type
        WebViewScreen.js                   # NEW — hosts <WebView>, sets ActiveWebViewContext
        SettingsScreen.js                   # revised fields per PRD §2.3
        AddUrlScreen.js                       # NEW
    services/
      api.js                                   # + userSettings/savedUrls calls
    utils/
      injectionScript.js                          # NEW — builds the injection script string (§5.3)
```

**Screens being retired/replaced:** `UserDashboard.js` and `BettingScreen.js` (current) are superseded by `HomeScreen` / `TypeUrlListScreen` / `WebViewScreen` under the new flow — recommend removing once the new screens are in place, rather than keeping both.

---

## 8. Deployment Architecture

```
            ┌────────────────────────┐
            │   MongoDB Atlas (cloud)  │
            └───────────▲─────────────┘
                         │
            ┌────────────┴─────────────┐
            │  Backend host              │
            │  (Render / Railway / VM)    │
            │  - Node process, port 9000   │
            │  - needs persistent WS support │
            │    (NOT plain serverless/Lambda)│
            └────────────▲─────────────┘
                          │ HTTPS + WSS
       ┌──────────────────┴──────────────────┐
       ▼                                       ▼
┌──────────────┐                      ┌──────────────┐
│ Admin App      │                      │ User App        │
│ (EAS Build)     │                      │ (EAS Build)       │
│ Internal distrib. │                    │ Internal distrib.   │
│ or TestFlight/APK  │                    │ or TestFlight/APK     │
└──────────────┘                      └──────────────┘
```

- **Backend hosting**: needs a host that supports long-lived WebSocket connections (Socket.IO) — rules out pure serverless (e.g. plain AWS Lambda); a small always-on VM, Render, Railway, or Fly.io works. Must terminate TLS (HTTPS/WSS) in front of it.
- **MongoDB**: continue with Atlas; ensure the deployment host's outbound IP is allow-listed (same issue we hit locally) — for a fixed host this is a one-time setup vs. needing to re-whitelist every developer machine.
- **Env vars**: `MONGODB_URI`, `JWT_SECRET`, `PORT`, `CORS_ORIGIN` — move out of a committed `.env` into the hosting platform's secret manager for any non-local deployment.
- **Mobile distribution**: since there's no public signup and accounts are admin-provisioned, this is an **internal-distribution app**, not a public store listing — EAS Build with internal distribution (or direct `.apk` for Android / TestFlight for iOS) is sufficient; no App Store/Play Store review needed.
- **Pre-requisite**: Expo SDK 49 → 54 upgrade (already identified earlier) should happen before EAS builds are set up, since SDK 49 won't build against current Expo tooling either.

---

## 9. Summary of Changes Requiring Your Approval

1. Remove `User.websiteConfigs` + old `settings` fields (`defaultMarket`, `autoApply`, `maxBetPerEvent`, `dailyLimit`) — replaced by revised `settings` (defaultStake, direction, game, selectorKeys) + new `SavedUrl` collection.
2. Mark `Session` model + admin session/user-list REST routes as **legacy/unused** (Admin scope is now just 2 buttons).
3. Rename socket event `betEvent` → `gameEvent`.
4. Retire `UserDashboard.js` / `BettingScreen.js`, replaced by `HomeScreen` / `TypeUrlListScreen` / `WebViewScreen`.
5. New Selector Profile Registry is **developer-maintained in app code** (not user-editable, not stored in DB) — only the registry *key* is user-configurable via Settings.
6. Harden socket auth to verify JWT at connection time (`io.use()`) instead of trusting a post-connect `authenticate` event.

Let me know what to change — once approved, I'll break this into a build plan and start implementation.
