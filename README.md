# Cricket Game

A real-time cricket game-event broadcasting system. One **Admin** watches a live match and
signals simple events (**Up** / **Down**) to all connected **Users**. Each User pre-configures
automation that reacts to the matching signal by auto-filling and submitting a game-point entry
on a saved external site, opened inside the app via WebView.

Full spec: [PRODUCT_REQUIREMENTS.md](./PRODUCT_REQUIREMENTS.md) · Architecture: [TECHNICAL_DESIGN.md](./TECHNICAL_DESIGN.md)

## Roles

### Admin

Single screen, exactly two buttons — **Up** and **Down**. Pressing one instantly broadcasts that
signal to every connected User in real time. On Android, the physical volume buttons also trigger
Up/Down (requires the custom dev client — see [Mobile App](#mobile-app) below); iOS is
on-screen-buttons only, since Apple blocks generic hardware volume-key capture. No other screen,
no Settings/URL/Analytics access.

A header icon hides the whole screen to a plain solid-black view (nothing visible) — tap anywhere
on it to bring the screen back. Volume-button signal triggering keeps working the entire time it's
hidden.

### Super Admin

Separate login, separate role, two tabs — analytics only:
- **Users** — stat cards (Total / Online / Offline) plus the full user list with live
  online/offline status. Can add new Admin/User accounts, activate/deactivate them, and change
  their passwords.
- **Activity** — a merged activity feed (logins, settings changes, URL added/deleted, signal
  broadcasts), with General and Up/Down sub-tabs that can each be cleared independently.

Cannot trigger Up/Down signals — that stays exclusive to Admin.

### User

- **Home tab** — grid of site **Types** (All Panel, World 777, New World, NOH 555, Lords Exch,
  Radhe Exch, Ten Exch, Lotus, Lotus $, Ice Exch, Ice Exch 2). Tapping a Type shows its saved
  URLs; tapping a URL opens it in an in-app WebView.
- **Settings tab** — Default Stake, Direction (`up`/`down` — the match filter against the
  Admin's broadcast signal), Game (`ball` only for now), and a Selector Key per Type (All Panel /
  New World / World 777 share one combined field).
- **Add URL tab** — save a URL under a Type; saved URLs list with delete.
- **Core trigger logic** — once a saved URL is open and loaded in the foreground, the app
  immediately auto-fills the Default Stake on that page via injected JavaScript (independent of
  any signal). When the Admin's broadcast signal then matches the User's configured Direction,
  the app clicks the submit/confirm element — the amount was already filled in, so only the
  click is gated on the signal. No match, or no URL open → no-op (silent, by design).

## Tech Stack

### Backend (`backend/`)

- Node.js + Express + TypeScript
- Socket.IO (JWT-authenticated at handshake) for real-time signal broadcasting
- MongoDB + Mongoose
- JWT access + refresh tokens, bcrypt password hashing
- Zod request validation, Swagger docs at `/api-docs`

### Mobile App (`mobile-app/`)

- React Native + TypeScript, Expo SDK 54
- Redux Toolkit (auth/session, signal state, active-WebView tracking)
- React Query (settings, saved URLs, admin analytics — all server data)
- Socket.IO client, `react-native-webview` for site automation
- `expo-secure-store` for token storage
- Custom Expo config plugin (`plugins/withVolumeButtons.js`) for Android physical
  volume-button capture — requires a custom dev client, not plain Expo Go (see below)

## Project Structure

```
backend/
  src/
    auth/        # login, refresh tokens, JWT
    users/       # user model, profile
    settings/    # per-user Default Stake / Direction / Selector Keys
    urls/        # saved URL CRUD
    signals/     # signal broadcast + signal_logs
    admin/       # user list, create/status/password management, merged activity logs (super-admin-only)
    logs/        # generic activity log (logins, settings/url changes)
    socket/      # Socket.IO bootstrap, JWT handshake auth, online-user tracking
    middleware/  # auth/role guards, error handling
    config/      # env validation, db connection, swagger, shared Type registry
  seed-admin.ts  # creates 1 admin + 2 test users

mobile-app/
  plugins/withVolumeButtons.js   # Android volume-button config plugin
  src/
    screens/admin/        # Dashboard (2 buttons)
    screens/superadmin/   # Users, Activity (Super Admin's two analytics tabs)
    screens/user/         # Home, Settings, Add URL, TypeUrlList, WebView
    navigation/       # Root/Super-Admin-tab/User-tab navigators
    store/            # Redux slices (auth, signal, activeWebView)
    api/              # React Query hooks per backend module
    automation/       # WebView JS-injection engine — separate fill (on load) and click
                       # (on matching signal) scripts, retry/poll, promise-based trigger
    config/types.ts          # canonical Type registry (shared with backend)
    config/selectorProfiles.ts  # developer-maintained DOM selectors per Selector Key
```

## Running Locally

### Prerequisites

- Node.js 18+
- MongoDB (Atlas or local)
- Expo Go app (for the default flow) — or a custom dev client for Android volume buttons

### Backend

```bash
cd backend
npm install
cp .env.example .env   # fill in MONGODB_URI, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET
npm run seed:admin     # creates superadmin / SuperAdmin@123, admin / Admin@123,
                        # and testuser1 & testuser2 / User@123
npm run dev            # starts on PORT from .env (default 9000)
```

Swagger docs: `http://localhost:9000/api-docs`

### Mobile App

```bash
cd mobile-app
npm install
# extra.serverUrl in app.json already points at the deployed backend — only
# change it to your machine's LAN IP (e.g. http://192.168.x.x:9000) if you're
# running the backend locally instead
npx expo start
```

Scan the QR with Expo Go on your phone. Log in as the admin account on one device and a user
account on another to test the Up/Down → auto-trigger flow end to end.

#### Android physical volume buttons (optional)

Plain Expo Go cannot run the custom native module. To enable it on an Android admin device:

```bash
cd mobile-app
npx expo run:android   # builds + installs a custom dev client with the volume-button module
```

Then open the installed dev client app (not Expo Go) and connect to the same `expo start`
session as usual.

## Deployment

- **Backend** runs on Hostinger's Node.js hosting. Behind their reverse proxy,
  `app.set('trust proxy', 1)` is required for `express-rate-limit` to read the real client IP from
  `X-Forwarded-For` correctly — without it every request risks being keyed to the proxy's IP
  instead. Global `uncaughtException`/`unhandledRejection` handlers log the real error before
  exiting, so a crash always leaves a clear cause in the logs.
- **Mobile app** builds as a standalone Android APK via EAS:
  ```bash
  cd mobile-app
  eas build --platform android --profile apk
  ```
  Produces a directly-installable APK (no Play Store needed) — the download link is printed at
  the end of the build and also available on the EAS dashboard.

## Security Notes

- No public self-signup — accounts are created via `seed-admin.ts` or an admin-only flow.
- JWT access tokens (15m) + refresh tokens (30d) with rotation; refresh-token reuse revokes the
  session.
- Saved URLs must be `https://` (rejects `javascript:`/`data:` schemes).
- Selector Keys (e.g. `gameball`, `gameballNoH777`) are just identifiers chosen in Settings — the
  actual DOM selectors live in the developer-maintained `selectorProfiles.ts` registry, not in
  the database or anything user-editable.
