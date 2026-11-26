# Бэкенд

FastAPI-приложение - `amber-api/app/main.py` (+ роутеры `control.py`, `aml_control.py`, `analytics_report.py`, `sources.py`). База - PostgreSQL через SQLAlchemy async; схема - Alembic.

## Модули

| Модуль | Что внутри |
|---|---|
| `models.py`, `schemas.py`, `database.py` | таблицы, схемы запросов, подключение |
| `main.py` | эндпоинты, `TRANSITIONS`, таймеры, WebSocket |
| `deal_state.py` | системные переходы, сроки (депозит, "Приступить", работа), блокировка сделки |
| `terms.py`, `money.py`, `links.py` | формат условий и отпечаток, расчёт денег, запрет ссылок |
| `deposit.py`, `ton_proof.py` | депозит (курьер, свой перевод), проверка владения кошельком |
| `worker.py`, `watcher.py` | воркер и наблюдатель |
| `chain/` | адрес и данные сейфа, команды, чтение, кошелёк оператора, toncenter |
| `safety.py`, `trust.py`, `limits.py`, `ratelimit.py`, `startup_guard.py`, `heartbeat.py` | [защиты](./protections) |
| `aml*.py`, `prohibited.py` | AML и подозрительные слова |
| `incidents.py`, `control.py`, `staff.py` | инциденты, "Контроль", роли сотрудников |
| `notifications.py`, `bot_texts.py` | сообщения бота на языке получателя, `pg_notify` |
| `files.py` | PDF в Telegram-канале (`file_id`, SHA-256) |
| `services.py`, `passport.py`, `sources.py` | услуга по ссылке, паспорт сделок, источники пользователей |
| `analytics*.py`, `gas_ledger.py`, `operator_funds.py` | бизнес-аналитика, учёт газа, баланс оператора |

## Основные таблицы

`users` (Telegram ID, кошелёк, язык, принятые правила, личная ссылка, паспорт, источник), `deals` (условия, `terms_hash`, статус, стороны, кошельки, сейф, сроки, итоги AML), `deal_events` (журнал), `chain_operations` (очередь), `incidents`, `staff`, `system_state` (служебные отметки), `wallet_challenges`, `uploads`, `services`, `aml_checks`, `aml_list`, `activity_days`, `metric_samples`, `gas_days`, `operator_peers` (адреса сейфов в истории оператора - для учёта газа).

## Эндпоинты (главное)

Полный список эндпоинтов со схемами запросов и ответов строит сам FastAPI: `/docs` (и `/openapi.json`) - только на dev-стенде (`ENV=dev`), на проде выключено. Что возвращают главные функции - на странице [Ключевые функции бэкенда](./key-functions).

| Путь | Назначение |
|---|---|
| `GET /api/me`, `POST /api/me/terms`, `POST /api/me/language` | кто я, роли, принятие правил, язык |
| `POST /api/deals`, `GET /api/deals/my`, `GET /api/deals/{id}` | создать, список, карточка (роль, условия, сроки, журнал) |
| `POST /api/deals/{id}/{action}` | все действия сделки (`TRANSITIONS`) |
| `POST /api/deals/{id}/deposit/request · signed · sent · topup` | депозит |
| `GET/DELETE /api/wallet`, `POST /api/wallet/challenge · proof`, `GET /api/wallet/balance` | кошелёк |
| `POST /api/files`, `…/attachment/send` | PDF условий |
| `GET /api/activity` | лента событий моих сделок |
| `GET /api/me/invite`, `GET /api/invite/{code}` | личная ссылка, адресные сделки |
| `POST /api/services`, `GET /api/services/{code}`, `POST …/order` | услуга по ссылке |
| `GET/POST /api/me/passport`, `GET /api/public/passport/{code}` | паспорт сделок |
| `GET /api/public/deal-check` | проверка сделки по номеру и сумме (без авторизации) |
| `GET /api/arbiter/disputes`, `/api/admin/staff…` | арбитраж, сотрудники |
| `/api/control/…` | инциденты, пауза, кошелёк оператора, AML-списки |
| `/api/analytics/report · export` | бизнес-аналитика, выгрузка в Excel через бота |
| `GET /api/health` | состояние служб для внешнего монитора |
| `WS /ws` | события `deal_updated` |
| `/api/dev/…` | только `ENV=dev`: имитация депозита, машина времени, тестовые tUSDT |

## Сотрудники и "Контроль"

- Роли (`staff.py`): владелец (`OWNER_TELEGRAM_ID`, все роли, назначает остальных), `arbiter`, `dispatcher`, `deputy` (может включить паузу выплат), `analyst`. Таблица `staff` - сама журнал: строки не удаляются, снятие ставит `removed_at`.
- **Инциденты** (`incidents.py`): одна открытая строка на "сделка + вид", повтор увеличивает счётчик; сделанное системой пишется сразу закрытым. Важность critical / warning / info. Диспетчеру - ежедневная сводка, срочное - сразу (не чаще раза в час).
- Действовать (закрыть, кнопки денег) можно только по взятому на себя инциденту и пока по сделке нет незавершённого поручения. Кнопки, двигающие деньги, - только владелец (через ту же очередь поручений).
- Инструкции сотрудников - закрытые, в документах владельца.

## Миграции

Изменил модель → `alembic revision --autogenerate` → **прочитать миграцию** (переименование колонки autogenerate видит как "удалить + создать" = потеря данных) → закоммитить. Контейнер бэкенда при старте выполняет `alembic upgrade head`; миграция упала - сервер не стартует (намеренно). Миграции только расширяющие; удаление колонки - в два релиза. См. [Окружения и выкатка](./environments).

## Сообщения бота

Код передаёт `Msg(ключ, **значения)` (`bot_texts.py`); строка собирается в момент отправки на языке получателя (выбор в Профиле → язык Telegram → русский). Бот пишет только тем, кто нажал "Старт".
