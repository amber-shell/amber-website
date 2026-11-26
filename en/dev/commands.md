# Commands

Commands are for **PowerShell** (Git Bash breaks `/workspace` paths in Docker). Run from `amber-api/` unless stated otherwise.

## Backend

```powershell
docker compose up -d                          # db, backend, operator, watcher, backup (+ ngrok in the dev profile)
docker compose build backend operator watcher # after code changes
docker compose logs backend --tail 50
docker compose logs backend | Select-String "Running upgrade"   # did the migration apply (it is at the start of the log)
docker compose run --rm -T -v "${PWD}:/app" backend python -m pytest -q
```

If Cyrillic in the output turns into garbage, run first: `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`. SQL noise in the log - `SQL_ECHO=0` in `.env`.

## Migrations

```powershell
docker compose run --rm -v "${PWD}:/app" backend alembic revision --autogenerate -m "what changed"   # on a Linux server add --user root (the file is written into the mounted folder)
# read the created file in migrations/versions/ - MANDATORY
docker compose build backend; docker compose up -d   # the migration applies at start
docker compose exec db psql -U postgres -d ambershell -c "SELECT * FROM alembic_version;"
```

## Blockchain

```powershell
docker compose run --rm backend python -m app.chain.check_escrows <safe address>   # read a safe, check the cell and the address
docker compose run --rm operator python -m app.chain.operator_wallet info          # operator wallet: address, balance, seqno
```

## Contract (Acton)

```powershell
docker compose run --rm -T -w /workspace/escrow acton build
docker compose run --rm -T -w /workspace/escrow acton test
docker compose run --rm -T -w /workspace/escrow acton test --mutate --mutate-contract Escrow
# rehearsal on top of the real testnet state / a real send (flags BEFORE the script path):
docker compose run --rm -T -w /workspace/escrow acton script --fork-net testnet scripts/<name>.tolk <args>
docker compose run --rm -T -w /workspace/escrow acton script --net testnet scripts/<name>.tolk <args>
```

Rebuild the Acton image only when its version changes: `docker compose --profile tools build acton`. Scripts are in `amber-api/blockchain/escrow/scripts/` (described in the project's `README.md`). Tolk pitfalls: `operator` is a reserved word; test names become get-method ids and can collide.

## Frontend

```powershell
cd client
npm ci            # strictly from package-lock, install scripts disabled
npm run dev       # http://localhost:3000
npx next build    # build - also catches compile errors
npm test          # UI checks (amber-app/tests): deal buttons, en/ru dictionaries, practice deal; one set - npm test -- flow
```

## Documentation

```powershell
cd docs/site
npm ci
npm run dev       # live preview, only while editing
npm run build     # build + dead link check
```

## Backups

```powershell
# restore: only into a new or empty database; the private key is mounted temporarily
docker compose run --rm -v <key folder>:/key:ro backup restore.sh latest ambershell_restore
```

## Commit rules

- Branch `dev`; the commit mentions the task code (SEC-…, OPS-…, GROW-…).
- A dependency update is a **separate commit**, the version at least two weeks old, pinned exactly.
- Never commit secrets (`.env*`, `wallets.toml`).
