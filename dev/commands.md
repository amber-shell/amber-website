# Команды

Команды - для **PowerShell** (Git Bash ломает пути `/workspace` в Docker). Из папки `amber-api/`, если не сказано иное.

## Бэкенд

```powershell
docker compose up -d                          # db, backend, operator, watcher, backup (+ ngrok в профиле dev)
docker compose build backend operator watcher # после изменения кода
docker compose logs backend --tail 50
docker compose logs backend | Select-String "Running upgrade"   # применилась ли миграция (она в начале лога)
docker compose run --rm -T -v "${PWD}:/app" backend python -m pytest -q
```

Кириллица в выводе превращается в "кракозябры" - перед командой: `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`. Шум SQL в логе - `SQL_ECHO=0` в `.env`.

## Миграции

```powershell
docker compose run --rm -v "${PWD}:/app" backend alembic revision --autogenerate -m "что изменилось"   # на Linux-сервере добавить --user root (файл пишется в смонтированную папку)
# прочитать созданный файл в migrations/versions/ - ОБЯЗАТЕЛЬНО
docker compose build backend; docker compose up -d   # миграция применится при старте
docker compose exec db psql -U postgres -d ambershell -c "SELECT * FROM alembic_version;"
```

## Блокчейн

```powershell
docker compose run --rm backend python -m app.chain.check_escrows <адрес сейфа>   # прочитать сейф, сверить ячейку и адрес
docker compose run --rm operator python -m app.chain.operator_wallet info          # кошелёк оператора: адрес, баланс, seqno
```

## Контракт (Acton)

```powershell
docker compose run --rm -T -w /workspace/escrow acton build
docker compose run --rm -T -w /workspace/escrow acton test
docker compose run --rm -T -w /workspace/escrow acton test --mutate --mutate-contract Escrow
# репетиция поверх настоящего состояния testnet / настоящая отправка (флаги - ДО пути к скрипту):
docker compose run --rm -T -w /workspace/escrow acton script --fork-net testnet scripts/<имя>.tolk <аргументы>
docker compose run --rm -T -w /workspace/escrow acton script --net testnet scripts/<имя>.tolk <аргументы>
```

Образ Acton пересобирать только при смене версии: `docker compose --profile tools build acton`. Скрипты - в `amber-api/blockchain/escrow/scripts/` (описание - `README.md` проекта). Подводные камни Tolk: `operator` - зарезервированное слово; имена тестов становятся id get-методов и могут совпасть.

## Фронт

```powershell
cd client
npm ci            # строго по package-lock, без установочных скриптов
npm run dev       # http://localhost:3000
npx next build    # сборка - проверяет и ошибки компиляции
npm test          # проверки интерфейса (amber-app/tests): кнопки сделки, словари en/ru, учебная сделка; один набор - npm test -- flow
```

## Документация

```powershell
cd docs/site
npm ci
npm run dev       # предпросмотр, только на время правки
npm run build     # сборка + проверка мёртвых ссылок
```

## Бэкапы

```powershell
# восстановление: только в новую или пустую базу; закрытый ключ монтируется на время
docker compose run --rm -v <папка с ключом>:/key:ro backup restore.sh latest ambershell_restore
```

## Правила для коммитов

- Ветка `dev`; в коммите - код задачи (SEC-…, OPS-…, GROW-…).
- Обновление зависимости - **отдельный коммит**, версия не моложе двух недель, точная версия.
- Секреты не коммитить (`.env*`, `wallets.toml`).
