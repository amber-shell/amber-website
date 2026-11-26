# Environments and deployment

## Two stands

New features are tested on a "training stand" without touching live deals.

| | prod | dev |
|---|---|---|
| Git branch | `master` | `dev` (we work here and merge finished work into master) |
| Backend | VPS (own domain + HTTPS) | the developer's laptop, Docker Compose + ngrok |
| Frontend | Vercel project `amber-shell` (branch master) | Vercel project `amber-shell-dev` (branch dev, Root Directory `client`) |
| Bot | `@ambershell_bot` | a separate dev bot |
| Database | its own | its own (volume `server_pgdata`) |
| Operator wallet | **its own** | its own |
| Network | mainnet | testnet (test jetton tUSDT, 6 decimals) |

- Each stand has **its own bot**: initData is signed with the bot token, and the Mini App is bound to the bot and the frontend address.
- Each stand has **its own operator wallet**: transactions are numbered (seqno), two workers sharing a wallet would get in each other's way.
- Compose has no `container_name` and no `name:`: the project name = the folder name (`server`), and the database volume name depends on it. **Do not rename the folder** - you would get a new empty database.
- Compose profiles: `dev` - ngrok (laptop, `COMPOSE_PROFILES=dev`), `prod` - Caddy with HTTPS (VPS, `COMPOSE_PROFILES=prod` and `API_DOMAIN`). Caddy obtains and renews the Let's Encrypt certificate itself and proxies the API and WebSocket (`amber-api/tools/caddy/Caddyfile`).
- The database password is `POSTGRES_PASSWORD` in `.env` (Latin letters and digits only). It is set when the database volume is created: changing `.env` later does not change the password in the database. In production the services refuse to start with the password `postgres`.
- Backend containers run as the `app` user (not root). One-off commands that write into a mounted folder on a Linux server (`operator_wallet create`, `alembic revision`) - with `docker compose run --user root ...`.
- Docker logs are capped (10 MB × 5 files per service); every service has `restart: always`.

## Variables

Templates without secrets - `amber-api/.env.example`, `amber-app/.env.example`. Secrets:

- `amber-api/.env` - bot token, toncenter / TonAPI keys, settings (in `.gitignore`);
- `amber-api/.env.operator` - the operator mnemonic, **for the `operator` service only**;
- `amber-api/.env.backup` - backup cloud keys, for the `backup` service only;
- `blockchain/**/wallets.toml`, `blockchain/**/.env` - Acton wallets (testnet).

`.dockerignore` must exclude `blockchain/` and `tools/` - otherwise wallet keys would end up in the backend image.

Important switches: `ENV` (`dev` enables dev endpoints; production - `prod`), `CHAIN_MODE` (`simulate` / `chain`; the old `testnet` = `chain`), `TON_NETWORK`, `REQUIRE_WALLETS`, `AML_MODE`. Dangerous combinations are rejected by the [start-up guard](./protections#startup).

## Deployment rules with live deals

The container is an "employee", the database is a "safe with documents" (a separate volume a rebuild does not touch), the money is in smart contracts. Already handled: the worker checks an interrupted task against the safe before retrying; timers that expired during downtime and deposits that arrived are processed after start.

1. **Additive migrations only.** Renaming or dropping a column takes two releases (first the code stops using it, then we drop it). Before a production migration - `pg_dump`.
2. **Do not remove a status** while deals are in it; old deals need a way out.
3. **Old safes live with old contract code**: the backend must know every version while live deals use it.
4. **The terms fingerprint format** changes only via `TERMS_FORMAT_VERSION`.

## Production deployment order

1. Verified on dev.
2. Back up the production database.
3. Merge `dev` → `master`.
4. On the VPS: `git pull`, `docker compose build`, `docker compose up -d`.
5. In the backend log - the migration line (or its absence) and uvicorn starting.
6. Vercel rebuilds `amber-shell` from `master` by itself.

## Before production (not done)

A VPS with HTTPS and port 5432 closed, a real Postgres password, scheduled off-site backups, the operator key in a secret store, an external monitor on `/api/health`, a multisig arbiter, a small-amount test with real USDT, an independent contract audit.
