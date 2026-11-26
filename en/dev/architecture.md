# Architecture

## Services

All backend services share one image (`amber-api/Dockerfile`) with different start commands. Docker Compose (`amber-api/docker-compose.yml`):

| Service | Command | What it does | Secrets |
|---|---|---|---|
| `db` | postgres 15 | the database (volume `server_pgdata`) | DB password |
| `backend` | `alembic upgrade head` + uvicorn | web API, WebSocket, deal timers | bot token |
| `operator` | `python -m app.worker` | **worker**: the only one that signs transactions | bot token + **operator key** (`.env.operator`) |
| `watcher` | `python -m app.watcher` | **watcher**: reads safes and sets money statuses, AML, gas accounting | bot token |
| `backup` | `tools/backup` | encrypted database backups every N hours, off-site copy | cloud keys (`.env.backup`) |
| `ngrok` | `dev` profile | tunnel to the backend on the developer's laptop | ngrok token |
| `acton` | `tools` profile | contracts CLI (not a server, run on demand) | - |

::: warning The operator key belongs to the worker only
The web API does not import the operator wallet and does not receive `.env.operator`. Breaking into the web server does not give the right to sign transactions.
:::

## How they talk

```
 Telegram Mini App (client)
      │  HTTPS (initData in a header)           WebSocket /ws (initData as the first message)
      ▼                                          ▲
 ┌──────────┐   chain_operations (queue)    ┌──────────┐
 │ backend  │ ────────────────────────────► │ operator │ ──► TON blockchain (commands to safes)
 │ web API  │ ◄── pg_notify('deal_updated') │ worker   │
 └──────────┘                               └──────────┘
      ▲
      │ pg_notify                           ┌──────────┐
      └──────────────────────────────────── │ watcher  │ ◄── TON blockchain (get-method reads)
                                            └──────────┘
                     all through PostgreSQL
```

- **Task queue.** The web API never sends transactions itself: it writes a row to `chain_operations` **in the same database transaction** as the deal status change. Either both are written or neither. The worker takes tasks one by one. More - [Tasks, worker, watcher](./chain).
- **Screen updates.** Sockets live only in the web API. The worker and watcher send `pg_notify('deal_updated', deal_id)` inside their transaction (it goes out only after commit); the web API listens to the channel and forwards the event to both parties over WebSocket. The frontend re-fetches the deal on the event.
- **Bot messages** go out after commit (FastAPI background tasks; in the worker and watcher - after the transaction). Up to 3 attempts, only when the message definitely did not go out.

## The rules everything rests on

1. **Frontend buttons are display only.** What is allowed is checked by the backend (the `TRANSITIONS` dict in `amber-api/app/main.py`).
2. **Money statuses are set only by the system** (`funded`, `completed`, `refunded`) - by reading the safe, never on a user's word.
3. **Only the worker moves money**, and only through tasks.
4. **Locking.** Deal changes happen under `SELECT … FOR UPDATE` (`get_deal_locked`, `load_deal_locked`); background operations re-lock the deal and re-check the condition (safe to repeat).
5. **Terms are immutable**, the terms fingerprint is in the safe.
6. **The deal log is append-only** (`deal_events`).

## External services

| Service | Why | Variable |
|---|---|---|
| toncenter | reading safes, sending transactions | `TONCENTER_API_KEY` (key is tied to a network) |
| TonAPI | AML: address flags, USDT history | `TONAPI_API_KEY` (from tonconsole.com) |
| Telegram Bot API | initData, messages, PDF storage | `TELEGRAM_BOT_TOKEN`, `FILES_CHANNEL_ID` |
| OFAC SDN | sanctioned addresses (daily) | - |
