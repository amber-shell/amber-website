# Фронт (Mini App)

Next.js (App Router), **JavaScript**. Только `window.Telegram.WebApp` (официальный скрипт), без `@telegram-apps/sdk`.

## Структура `amber-app/app/`

| Папка | Что внутри |
|---|---|
| `layout.jsx` | **серверный** layout: скрипт Telegram (`beforeInteractive`), шрифты Inter и Geist Mono, тема до первой отрисовки |
| `utils/ClientProviders.jsx` | провайдеры: тема → WebSocket → `/api/me` → язык → TON Connect → каркас |
| `providers/` | `ThemeProvider`, `MeProvider` (один `/api/me` на приложение), `LanguageProvider` |
| `shell/` | нижнее меню, "Назад" Telegram (`useTelegramBackButton`, стек экранов `navStack`), окно правил, ссылка запуска (`useStartParam`) |
| `ui/` | дизайн-система: `Button`, `Card`, `Sheet`, `Field`, `Tabs`, `Amount`, `StatusPill`, `Memo`, `HelpTip`, `Skeleton`… |
| `deal/` | страница сделки: логика `flow.js`, загрузка `useDeal.js`, блоки (шапка, сумма, шкала, "что дальше", вкладки, кнопки), шторки `sheets/` |
| `wallet/` | TON Connect (`WalletProvider`), карточка кошелька, кран tUSDT (dev) |
| `tutorial/` | учебная сделка: движок в памяти + настоящие блоки страницы сделки |
| `i18n/` | словари `en.js`, `ru.js`, функции `t()` / `tl()` |
| `styles/` | токены тем, база, компоненты, экраны, анимации |
| `lib/` | обёртки Telegram, форматирование, официальные ссылки, правила |
| страницы | `/`, `/deals`, `/deals/[id]`, `/createdeal…`, `/services/[code]`, `/activity`, `/profile`, `/arbiter`, `/control`, `/staff`, `/analytics`, `/passport/[code]`, `/official`, `/tutorial` |

## Главные правила

- **Кнопки - только отображение.** Что показать для статуса и роли - `deal/flow.js` (`progress`, `nextStep`, `dealActions`); что разрешено - решает бэкенд. После любого действия - перечитать сделку с сервера, без локальных `setDeal({status})`.
- **Каждый `fetch` к API шлёт `'ngrok-skip-browser-warning': 'true'`** - иначе ngrok отдаёт HTML без CORS, и браузер пишет "Failed to fetch" без следов на сервере.
- **WebSocket:** initData первым сообщением; "подключено" - только после `authenticated` (страницы перечитывают данные при каждом подключении - события не теряются); код 4401 - не переподключаться; backoff 1→2→4→8→15 сек; отключение при сворачивании.
- **Сравнение id** - всегда `String(a) === String(b)`.
- Закреплённые панели (кнопки внизу) - через портал в `body`; **не анимировать `transform` на обёртках страниц** (иначе `position: fixed` внутри поедет).
- Новый CSS-класс - сначала поиск по `styles/` (уже были конфликты имён).

## Тексты и языки

Все тексты - в словарях с одинаковыми ключами (`i18n/en.js`, `i18n/ru.js`). Язык - выбор в Профиле → язык Telegram (`ru*` → русский, иначе английский). Формы множественного числа - объект `{ one, few, many, other }`. Правило: наборы ключей в обоих словарях одинаковые, переменные `{…}` совпадают.

## Тема и дизайн

Токены цветов обеих тем - `styles/tokens.css` (`<html data-theme>`), выбор Системная / Светлая / Тёмная хранится в облаке Telegram. Фирменный цвет `#FFAE00`; в светлой теме для текста - более тёмный янтарь (контраст). Анимации - `styles/fx.css`; при "уменьшить движение" перемещения выключаются, индикаторы загрузки остаются.

## TON Connect

`@tonconnect/ui-react` (точная версия). Манифест собирается по адресу стенда (`app/tonconnect-manifest.json/route.js`). Привязка - только с ton_proof ([Кошельки и депозит](./deposit)). Окно TON Connect - свой слой выше шторок; системная "Назад" Android у TON Connect выключена (`enableAndroidBackHandler={false}`).

## Переменные (Vercel)

`NEXT_PUBLIC_API_URL` (без слэша на конце), `NEXT_PUBLIC_MINI_APP_LINK`, `NEXT_PUBLIC_TONVIEWER_URL`, `NEXT_PUBLIC_DEV` (dev-кнопки - только dev-стенд), `NEXT_PUBLIC_CHANNEL_LINK`, `NEXT_PUBLIC_LIFELINE_URL`, `NEXT_PUBLIC_DOCS_URL`, `NEXT_PUBLIC_DEBUG` (eruda), `CSP_REPORT_ONLY`. Шаблон - `amber-app/.env.example`. `NEXT_PUBLIC_*` вшиваются при сборке - после изменения нужен Redeploy.

## Отладка в Telegram

`Script error. at 0:0` - ошибка из чужого скрипта без `crossorigin`. Инспектор WebView: Android - Настройки Telegram → 10 тапов по версии → Debug → Enable WebView Debug → `chrome://inspect`; Desktop - Settings → Advanced → Experimental → Enable webview inspecting.
