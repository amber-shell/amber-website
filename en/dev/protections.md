# Protections

Each protection answers a specific way to cause harm. Numeric anti-fraud and review thresholds are deliberately not listed here (staff know them); defaults are in the code, variables in `amber-api/.env.example`.

## At start-up (SEC-12) - `startup_guard.py` {#startup}

A service will not start with dangerous settings: `ENV` must be `dev`/`prod`; not dev → `REQUIRE_WALLETS=1` and `CHAIN_MODE` ≠ `simulate`, the database password is not `postgres` are required; `ENV=dev` on mainnet - refused; an unknown `AML_MODE` - refused; a circuit-breaker limit below a single deal amount - refused.

## Pilot limits (SEC-03) - `limits.py`

Minimum and maximum deal amount (`MIN_DEAL_AMOUNT`, `MAX_DEAL_AMOUNT`), open deals per person (`MAX_ACTIVE_DEALS`).

## Protecting the platform's gas (SEC-04)

Every safe costs gas, and a deal cancelled after "Accept" leaves its battery in the safe forever. So on "Accept", per customer: a cap on accepted unpaid deals, a cooldown after a streak of cancellations without payment, a daily platform-wide cap on new safes (exceeding it is a critical incident).

## Circuit breaker and "Payout pause" (SEC-02) - `safety.py`

- **The pause** (the `money_pause` mark in `system_state`) holds tasks that give money out of a safe or from the operator wallet to people; protective tasks (deploy, cancel, emergency deadline extension, deposit confirmation) keep running. Tasks are not lost and run after the pause is lifted.
- **The circuit breaker**, right before sending, counts payouts and refunds per hour and per day (number and amount). Exceeding it - do not send, switch on the pause, raise a critical incident. The limit grows with load: max(minimum, factor × peak of past hours/days over 7 days).
- The owner or a deputy (`deputy`) can switch the pause on; only the owner can lift it.

Honest limit: a stolen operator key is not stopped by the circuit breaker - the thief sends commands to safes directly. Against that - key isolation (SEC-01) and operator replacement by the arbiter.

## Payout review (account trust) - `trust.py`

Before the **first** `release` send, the worker checks risk signals (a large payout, a cycle that is too fast, a repeating pair of parties, a new account with many funded deals, a recent change of the executor's wallet, lost disputes, suspicious words in the terms, AML). With signals present, the payout **waits for a human**: a `payout_review` incident; a dispatcher or the owner (not a party to the deal) taps "Approve" or "Reject and send to the arbiter" (the deal goes into a dispute). Refunds to the customer are not held - they go to the customer's verified wallet.

## AML (SEC-15) - `aml.py`, `aml_flow.py`

Our own free check: TonAPI "scam" flags (`is_scam`), our block/allow lists, the OFAC sanctions list, the wallet's USDT sources. A traffic light: red / yellow / unknown / green. Check points: wallet binding, "Accept" (both parties), the deposit (the real USDT senders), before the payout (the executor again). `AML_MODE`: `off` / `monitor` (incidents, no blocking - current) / `enforce` (refusal on "Accept" and on binding, payout held). The check log is `aml_checks`, the lists are `aml_list` (any dispatcher can block, only the owner can allow).

Honest limit: professional laundering (fresh addresses, bridges) is not caught by our own check; whether it is sufficient is a question for a lawyer.

## Prohibited deals (LEG-03) - `prohibited.py`

A mandatory tick on creation (`400 prohibited_ack_required`). Suspicious words in the title, description, criteria - a flag for a human **without blocking** (the creator sees nothing): an incident; staff close a false alarm or cancel the deal before the deposit.

## Rate limiting (SEC-12) - `ratelimit.py`

A token bucket per IP (an ASGI middleware, inside CORS - so a 429 carries the CORS header), per user (after the initData signature check), separate buckets for heavy actions and public pages. `429 rate_limited` + `Retry-After`. Counters live in the memory of a single process.

## Authorization - `security.py`

`Authorization: Bearer <initData>`: HMAC per the Telegram spec, `auth_date` no older than a day. `test_init_data` is accepted only with `ENV=dev`. WebSocket: initData as the first message (not in the URL - it would end up in proxy logs).

## Heartbeats (OPS-04) - `heartbeat.py`

The web API, worker and watcher write marks to `system_state`; silence longer than `HEARTBEAT_STALE_MINUTES` → a critical incident. `GET /api/health` (no auth) - 503 if anyone is silent or the database is unreachable: for an **external** monitor.

## Backups (OPS-02) - the `backup` service

`pg_dump` every `BACKUP_EVERY_HOURS` → check the dump is readable → encrypt with an **age public key** (the private key is not on the server) → off-site copy (rclone) → report to the database. No fresh copy → a critical incident. Restore - `restore.sh`, only into a new or empty database.

## Frontend (SEC-09, SEC-11)

CSP and security headers (`amber-app/next.config.mjs`), `npm ci` with install scripts disabled, eruda only behind a flag and with SRI, vulnerability checks in CI (`.github/workflows/audit.yml`). Anti-phishing: the "work only after Funded" warning, a public `/official` page with a deal check by number **and** amount.
