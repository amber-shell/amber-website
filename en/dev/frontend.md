# Frontend (Mini App)

Next.js (App Router), **JavaScript**. Only `window.Telegram.WebApp` (the official script), no `@telegram-apps/sdk`.

## The `amber-app/app/` structure

| Folder | Contents |
|---|---|
| `layout.jsx` | a **server** layout: the Telegram script (`beforeInteractive`), Inter and Geist Mono fonts, theme before first paint |
| `utils/ClientProviders.jsx` | providers: theme → WebSocket → `/api/me` → language → TON Connect → shell |
| `providers/` | `ThemeProvider`, `MeProvider` (one `/api/me` for the whole app), `LanguageProvider` |
| `shell/` | bottom navigation, Telegram "Back" (`useTelegramBackButton`, screen stack `navStack`), terms gate, launch link (`useStartParam`) |
| `ui/` | design system: `Button`, `Card`, `Sheet`, `Field`, `Tabs`, `Amount`, `StatusPill`, `Memo`, `HelpTip`, `Skeleton`… |
| `deal/` | the deal page: logic `flow.js`, loading `useDeal.js`, blocks (header, amount, progress, next step, tabs, buttons), sheets `sheets/` |
| `wallet/` | TON Connect (`WalletProvider`), wallet card, tUSDT faucet (dev) |
| `tutorial/` | the practice deal: an in-memory engine + the real deal page blocks |
| `i18n/` | dictionaries `en.js`, `ru.js`, `t()` / `tl()` |
| `styles/` | theme tokens, base, components, screens, animations |
| `lib/` | Telegram wrappers, formatting, official links, terms |
| pages | `/`, `/deals`, `/deals/[id]`, `/createdeal…`, `/services/[code]`, `/activity`, `/profile`, `/arbiter`, `/control`, `/staff`, `/analytics`, `/passport/[code]`, `/official`, `/tutorial` |

## Key rules

- **Buttons are display only.** What to show for a status and role lives in `deal/flow.js` (`progress`, `nextStep`, `dealActions`); what is allowed is decided by the backend. After any action - re-fetch the deal from the server, no local `setDeal({status})`.
- **Every API `fetch` sends `'ngrok-skip-browser-warning': 'true'`** - otherwise ngrok returns an HTML page without CORS, and the browser reports "Failed to fetch" with no trace on the server.
- **WebSocket:** initData as the first message; "connected" only after `authenticated` (pages re-fetch on every connection - no events are lost); code 4401 - do not reconnect; backoff 1→2→4→8→15 s; disconnect when the app is hidden.
- **Comparing ids** - always `String(a) === String(b)`.
- Pinned panels (bottom buttons) - through a portal into `body`; **do not animate `transform` on page wrappers** (otherwise `position: fixed` inside drifts).
- A new CSS class - search `styles/` first (name clashes have happened).

## Texts and languages

All texts are in dictionaries with identical keys (`i18n/en.js`, `i18n/ru.js`). The language: the Profile choice → the Telegram language (`ru*` → Russian, otherwise English). Plural forms are an object `{ one, few, many, other }`. Rule: both dictionaries have the same key set and matching `{…}` variables.

## Theme and design

Colour tokens for both themes - `styles/tokens.css` (`<html data-theme>`); the System / Light / Dark choice is stored in Telegram Cloud Storage. Brand colour `#FFAE00`; in the light theme text uses a darker amber (contrast). Animations - `styles/fx.css`; with "reduce motion" movement is switched off, loading indicators stay.

## TON Connect

`@tonconnect/ui-react` (pinned exactly). The manifest is built from the stand's address (`app/tonconnect-manifest.json/route.js`). Binding only with ton_proof ([Wallets and deposit](./deposit)). The TON Connect modal has its own layer above sheets; TON Connect's Android back handler is off (`enableAndroidBackHandler={false}`).

## Variables (Vercel)

`NEXT_PUBLIC_API_URL` (no trailing slash), `NEXT_PUBLIC_MINI_APP_LINK`, `NEXT_PUBLIC_TONVIEWER_URL`, `NEXT_PUBLIC_DEV` (dev buttons - dev stand only), `NEXT_PUBLIC_CHANNEL_LINK`, `NEXT_PUBLIC_LIFELINE_URL`, `NEXT_PUBLIC_DOCS_URL`, `NEXT_PUBLIC_DEBUG` (eruda), `CSP_REPORT_ONLY`. Template - `amber-app/.env.example`. `NEXT_PUBLIC_*` are baked in at build time - a change needs a Redeploy.

## Debugging in Telegram

`Script error. at 0:0` - an error from a foreign script without `crossorigin`. WebView inspector: Android - Telegram Settings → tap the version 10 times → Debug → Enable WebView Debug → `chrome://inspect`; Desktop - Settings → Advanced → Experimental → Enable webview inspecting.
