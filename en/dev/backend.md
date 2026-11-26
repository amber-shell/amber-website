# Backend

The FastAPI app is `amber-api/app/main.py` (+ routers `control.py`, `aml_control.py`, `analytics_report.py`, `sources.py`). The database is PostgreSQL via async SQLAlchemy; the schema is managed by Alembic.

## Modules

| Module | Contents |
|---|---|
| `models.py`, `schemas.py`, `database.py` | tables, request schemas, connection |
| `main.py` | endpoints, `TRANSITIONS`, timers, WebSocket |
| `deal_state.py` | system transitions, deadlines (deposit, start, work), deal locking |
| `terms.py`, `money.py`, `links.py` | terms format and fingerprint, money math, link ban |
| `deposit.py`, `ton_proof.py` | deposit (courier, self-send), wallet ownership proof |
| `worker.py`, `watcher.py` | the worker and the watcher |
| `chain/` | safe address and data, commands, reading, operator wallet, toncenter |
| `safety.py`, `trust.py`, `limits.py`, `ratelimit.py`, `startup_guard.py`, `heartbeat.py` | [protections](./protections) |
| `aml*.py`, `prohibited.py` | AML and suspicious words |
| `incidents.py`, `control.py`, `staff.py` | incidents, "Control", staff roles |
| `notifications.py`, `bot_texts.py` | bot messages in the recipient's language, `pg_notify` |
| `files.py` | PDFs in a Telegram channel (`file_id`, SHA-256) |
| `services.py`, `passport.py`, `sources.py` | service by link, deal passport, user sources |
| `analytics*.py`, `gas_ledger.py`, `operator_funds.py` | business analytics, gas accounting, operator balance |

## Main tables

`users` (Telegram ID, wallet, language, accepted terms, personal link, passport, source), `deals` (terms, `terms_hash`, status, parties, wallets, safe, deadlines, AML results), `deal_events` (the log), `chain_operations` (the queue), `incidents`, `staff`, `system_state` (service marks), `wallet_challenges`, `uploads`, `services`, `aml_checks`, `aml_list`, `activity_days`, `metric_samples`, `gas_days`, `operator_peers` (safe addresses in the operator history - for gas accounting).

## Endpoints (main ones)

FastAPI builds the full endpoint list with request and response schemas itself: `/docs` (and `/openapi.json`) - on the dev stand only (`ENV=dev`), disabled in production. What the main functions return - see [Key backend functions](./key-functions).

| Path | Purpose |
|---|---|
| `GET /api/me`, `POST /api/me/terms`, `POST /api/me/language` | who am I, roles, accepting terms, language |
| `POST /api/deals`, `GET /api/deals/my`, `GET /api/deals/{id}` | create, list, deal card (role, terms, deadlines, log) |
| `POST /api/deals/{id}/{action}` | all deal actions (`TRANSITIONS`) |
| `POST /api/deals/{id}/deposit/request · signed · sent · topup` | deposit |
| `GET/DELETE /api/wallet`, `POST /api/wallet/challenge · proof`, `GET /api/wallet/balance` | wallet |
| `POST /api/files`, `…/attachment/send` | terms PDFs |
| `GET /api/activity` | activity feed of my deals |
| `GET /api/me/invite`, `GET /api/invite/{code}` | personal link, addressed deals |
| `POST /api/services`, `GET /api/services/{code}`, `POST …/order` | service by link |
| `GET/POST /api/me/passport`, `GET /api/public/passport/{code}` | deal passport |
| `GET /api/public/deal-check` | deal check by number and amount (no auth) |
| `GET /api/arbiter/disputes`, `/api/admin/staff…` | arbitration, staff |
| `/api/control/…` | incidents, pause, operator wallet, AML lists |
| `/api/analytics/report · export` | business analytics, Excel export via the bot |
| `GET /api/health` | service health for an external monitor |
| `WS /ws` | `deal_updated` events |
| `/api/dev/…` | `ENV=dev` only: simulated deposit, time machine, test tUSDT |

## Staff and "Control"

- Roles (`staff.py`): the owner (`OWNER_TELEGRAM_ID`, all roles, appoints the others), `arbiter`, `dispatcher`, `deputy` (can switch on the payout pause), `analyst`. The `staff` table is its own log: rows are never deleted, removal sets `removed_at`.
- **Incidents** (`incidents.py`): one open row per "deal + kind", a repeat increments a counter; what the system handled itself is written as already closed. Severity critical / warning / info. Dispatchers get a daily summary; urgent ones - at once (at most once an hour).
- Acting (closing, money buttons) is allowed only on an incident you took and only while the deal has no unfinished task. Money-moving buttons are owner-only (through the same task queue).
- Staff instructions are private, in the owner's documents.

## Migrations

Changed a model → `alembic revision --autogenerate` → **read the migration** (autogenerate sees a column rename as "drop + create" = data loss) → commit. The backend container runs `alembic upgrade head` at start; a failed migration means the server does not start (on purpose). Migrations are additive only; dropping a column takes two releases. See [Environments and deployment](./environments).

## Bot messages

Code passes `Msg(key, **values)` (`bot_texts.py`); the string is built at send time in the recipient's language (choice in the Profile → Telegram language → Russian). The bot can only write to users who tapped "Start".
