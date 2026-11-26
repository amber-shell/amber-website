# For developers

This section is for people who will maintain and develop AmberShell: how the system is built, why it is built this way, and how to work with it.

## AmberShell in a minute

A Telegram Mini App for USDT escrow deals (a jetton on TON). Every deal gets its own smart contract - the **safe**. The platform controls the safe through the **operator wallet** (pays gas, sends commands), but the contract can physically send money only to the executor, to the customer, or the fee to the fee wallet.

The backend is a **mirror of the blockchain**: the "Funded" status is set only after the backend has read the safe itself, never on the frontend's word.

## Stack

| Part | Technology |
|---|---|
| Client | Next.js (App Router), **JavaScript** (no TypeScript), Telegram Mini App, TON Connect |
| Backend | Python, FastAPI, SQLAlchemy (async, asyncpg), Alembic, PostgreSQL 15 |
| Blockchain from Python | tonutils (toncenter API), our own cell packing and ton_proof verification |
| Contracts | Tolk + Acton (emulator tests, mutation testing) |
| Runtime | Docker Compose; frontend on Vercel |
| Documentation | VitePress (`amber-website`) |

## Repositories

```
amber-api          the backend
  app/             FastAPI, worker, watcher, logic modules
  app/chain/       blockchain code: safe address and data, commands, reading, operator wallet
  migrations/      Alembic
  tests/           pytest
  blockchain/      Acton projects: escrow (the escrow contract), test-usdt (test jetton)
  tools/           Acton, backup and Caddy images
  docker-compose.yml
amber-app          Next.js - the Mini App
amber-emergency    the emergency refund page ("Lifeline") - lives outside our infrastructure
amber-website      this site
```

The frontend and the backend are deployed separately (Vercel and a VPS), so API changes are additive only: new
fields and values are added, old ones keep working while the deployed frontend uses them. Deploy order -
`amber-api` first, then `amber-app`.

## Where to start

1. [Architecture](./architecture) - which services exist and how they talk.
2. [Trust model](./trust-model) - who can do what and why.
3. [Deal lifecycle](./deal-lifecycle) - statuses, actions, terms format.
4. [Smart contract](./contract) - the deal safe.
5. [Tasks, worker, watcher](./chain) - how the backend moves money.
6. [Environments and deployment](./environments) and [Commands](./commands) - how to run and deploy.

::: tip The code is the source of truth
This documentation explains the design and the reasons behind decisions. If it disagrees with the code, the code is right - fix the document.
:::
