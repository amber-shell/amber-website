# Ключевые функции бэкенда

Здесь не все функции (их сотни), а те, через которые проходят главные сценарии: что делает, кто вызывает, что
возвращает и чего нельзя нарушать. Подробности каждой - в её docstring в коде. Эндпоинты со схемами запросов
и ответов FastAPI описывает сам: `/docs` на **dev-стенде** (на проде выключено).

Общие соглашения:

- **Суммы** в расчётах - целые минимальные единицы USDT (`1 USDT = 1 000 000`), в API и сообщениях - строки
  (`"37.37"`); `float` нигде не используется.
- **Commit делает вызывающий**, если не сказано иное: функции меняют объекты в сессии, а смена статуса, событие
  журнала и поручение воркеру фиксируются одной транзакцией.
- **Состояния сейфа** (`escrow_state`, `EscrowData.state`): `0` INITIALIZING, `1` AWAITING_DEPOSIT, `2` FUNDED,
  `3` RELEASED, `4` REFUNDED, `5` CANCELLED.

## Вход и сделки (`main.py`, `security.py`)

### `validate_init_data(init_data, max_age=86400) → dict`

`security.py`. Проверяет подпись initData Telegram (HMAC по спецификации) и возраст `auth_date`.

**Возвращает** объект пользователя Telegram: `id`, `first_name`, `last_name`, `username`, `language_code`,
`photo_url` (что прислал Telegram) + `_start_param` - параметр ссылки запуска (`deal_…`, `ref_…`, `invite_…`,
`passport_…`) или `None`.
**Ошибки:** `ValueError` - `Missing hash`, `Invalid signature`, `initData expired`, `No user in initData`, `Bot token
not configured`. Зависимость `verify_telegram_init_data` превращает их в `401`, а превышение частоты - в
`429 rate_limited` с `Retry-After`.

### `upsert_user(db, user_data) → User`

Создаёт или обновляет пользователя по данным из initData (имя, username, фото, язык Telegram). Новому пользователю
записывает первый источник (`apply_first_source`) и отметку активности. Делает `flush()`, **не** `commit()` - иначе
снялась бы блокировка сделки, взятая раньше в том же запросе.

### `get_deal_locked(db, deal_id) → Deal`

Загружает сделку с блокировкой строки (`SELECT … FOR UPDATE`) до конца транзакции; связи - `selectinload`
(не `joinedload`: Postgres не блокирует nullable-сторону outer join). Нет сделки → `404`. Системный вариант без
HTTP - `deal_state.load_deal_locked` (возвращает `None`).

### `build_deal(db, *, created_by, creator_id, title, …, payout, fee, …) → Deal`

Общая сборка новой сделки для "Создать сделку" и заказа по услуге. Берёт номер из `deal_number_seq`, считает
отпечаток условий **до** вставки и возвращает объект `Deal` (ещё не добавлен в сессию).

**Поля результата:** `id` (UUID4), `number`, условия (`title`, `description`, `acceptance_criteria`,
`delivery_fields`, `attachment`, `customer_brief`, `customer_attachment`), `amount` = депозит (`payout + fee`),
`fee_amount` (точная комиссия), `fee_bps`, `work_days`, `terms_version` (текущая, 7), `terms_hash`, `created_by`
(`customer` / `executor`), `customer_id` / `executor_id` (вторая сторона может быть `None`), `status = "created"`.

### `deal_action(deal_id, action, payload) → {"success": true, "status": "<статус>"}`

Эндпоинт `POST /api/deals/{id}/{action}` - **все** действия сторон и арбитра. Порядок: правило из `TRANSITIONS`
(роль, из каких статусов, в какой статус, кого уведомить) → блокировка сделки → проверка роли (`creator` / `invitee`
переводятся в `customer` / `executor` по `created_by`; сторона сделки никогда не получает роль арбитра) → проверки
конкретного действия → переход, событие журнала, поручение воркеру - одной транзакцией → после commit уведомления.

**Тело** (`DealActionPayload`): `terms_hash` (request, accept), `days` (продления, доработка, рассмотрение), `reason`,
`work` (submit: `text`, `fields`, `extra_links`), `text` + `links` (statement, ask_question), `addressee`
(`customer` / `executor` / `both`), `arbiter_id` (assign_case).
**Возвращает** новый статус; у действий без смены статуса (продление, заявление, вопрос) - текущий.
**Частые ошибки:** `403 Not allowed for your role`, `409 Action '…' is not allowed in status '…'`,
`400 terms_consent_required`, `409 terms_mismatch`, `400 wallet_required`, `409 active_deals_limit`,
`409 customer_unpaid_limit` / `customer_cooldown` / `deploy_daily_limit` (SEC-04), `409 statement_limit`,
`409 revision_limit`, `403 not_your_case`, `409 case_taken`.

### `open_dispute(db, deal, now, opened_by) → None`

Переводит сделку в спор: срок рассмотрения = сейчас + 30 дней, `ensure_emergency(срок)` поднимает аварийный срок
сейфа минимум до "сейчас + 60 дней", снимает просьбу о продлении и требование возврата, дело свободно.
`opened_by`: `customer` / `executor` / `staff` (отклонённая проверка выплаты). Уведомления арбитрам ставит вызывающий.

### `deposit_payer(db, deal, user_id, payer) → Address`

С какого кошелька вносят депозит: кошелёк сделки (по умолчанию) или кошелёк, подтверждённый сейчас в профиле
(ton_proof). Адрес возврата в сейфе от этого не меняется.
**Ошибки:** `409 deposit_wallet_not_verified` (чужой или неподтверждённый), `400 deposit_wallet_invalid`.

### `timeouts_loop()`

Фоновая задача веб-API раз в минуту: истёкшее окно депозита → отмена (+ `Cancel` сейфу); напоминания о сроках
работы, "Приступить", приёмки, "Вернуть деньги", рассмотрения спора; автоприёмка через 7 дней → `releasing`;
48 ч без ответа на "Вернуть деньги" → `refunding`; тревога об аварийном сроке спорных сделок; сводка "Контроля";
проверки "я жив" и бэкапов, замер онлайна раз в 5 минут. Каждая операция заново блокирует сделку и перепроверяет условие - повтор безопасен.

## Состояние и сроки (`deal_state.py`)

### `system_transition(db, deal, action, to_status, details=None)`

Переход от имени системы: меняет `status`, `status_changed_at` и пишет событие журнала с `actor_id = None`,
`actor_role = "system"`. Парная `system_event(db, deal, action, details)` - событие без смены статуса.

### `start_work_clock(deal, now) → None`

Вызывается на "Деньги внесены": `work_deadline` = сейчас + `work_days`, `start_deadline` = сейчас + 24 ч.
Напоминания, "положенные" уже в момент старта, отмечает отправленными.

### `extend_work_deadline(deal, days, now) → datetime`

Продлевает срок работы на `days`; если срок уже вышел - от "сейчас". **Возвращает** новый `work_deadline`.

### `reminder_stage(deadline, now) → int` и `start_stage(deadline, now) → int`

Какое напоминание положено сейчас. `reminder_stage` (срок работы): `0` - рано, `1` - меньше 3 дней, `2` - меньше
суток, `3` - срок вышел. `start_stage` (срок на "Приступить"): `0` - рано, `1` - осталось ≤ 6 ч, `2` - срок вышел.
Цикл таймаутов шлёт только самое свежее положенное напоминание.

## Деньги и условия (`money.py`, `terms.py`)

### `fee_on_top(payout, fee_bps) → Decimal`

Комиссия сверху для суммы исполнителя. Сумма - только целое число USDT, иначе `MoneyError("amount_not_integer")`.
`fee_on_top(Decimal("37"), 100)` → `Decimal("0.37")`.

### `deal_money(deal) → (deposit, fee, payout)`

Единственный расчёт денег сделки, **в минимальных единицах**, ровно как посчитает сейф. Работает для обеих моделей:
комиссия сверху (`deal.fee_amount` задан) и старая "из суммы" (`fee_amount = None` → `deposit × fee_bps // 10000`).
Пример: депозит 37,37 → `(37370000, 370000, 37000000)`. Строками - `split_deal(deal)` → `(fee, payout)`,
форматирование - `fmt_units(units)` → `"37.37"`.

### `canonical_terms(*, …, version=TERMS_FORMAT_VERSION) → dict` и `compute_terms_hash(terms) → str`

Канонический набор условий для отпечатка. Версии: v1-v2 - создатель всегда заказчик; v3 - `created_by`
и `creator_telegram_id`; v4 - + файл ТЗ; v5 - точная комиссия (`amount_units` - депозит, `fee_units`,
`payout_units`); v6 - + описание заказа; v7 - + файл ТЗ клиента. Старые сделки считаются по своей версии
(`deals.terms_version`). `compute_terms_hash` - SHA-256 (hex, 64 символа) от JSON с ключами по алфавиту, без
пробелов, UTF-8. **Формат существующей версии менять нельзя** - только новая версия.

## Сейф сделки (`chain/deal_escrow.py`, `chain/escrow_contract.py`, `chain/escrow_reader.py`)

### `prepare_escrow(deal, now=None) → str`

На "Принять": записывает в сделку версию сейфа (`escrow_version`, сейчас `0.3.0`), аварийный срок
(`emergency_at` = сейчас + окно депозита 12 ч 15 мин + срок работы + 30 дней), его потолок (`emergency_cap` = срок +
1 год) и адрес сейфа. **Возвращает** raw-адрес (`0:…`), он же в `deal.escrow_address`.

### `escrow_init_for_deal(deal) → EscrowInit`

Начальные данные сейфа из сделки по её версии (v3 - точная комиссия из `deal_money`, v2 - `fee_bps`). Нужна для
адреса и для деплоя; воркер перед деплоем пересобирает данные и сверяет адрес. Нет `emergency_at` →
`DealEscrowError("emergency_at_missing")`.

**Поля `EscrowInit`:** `version`, `deal_id` (UUID как 128-битное число), `emergency_at`, `amount` (депозит),
`fee` (v3) / `fee_bps` (v2), `emergency_cap` (0 - ставит контракт), `terms_hash` (256-битное число), `customer`,
`executor`, `fee_wallet`, `operator`, `arbiter`, `jetton_minter`.

### `escrow_address(init, workchain=0) → Address`

Адрес будущего сейфа = хеш StateInit (код + начальные данные). Совпадает с Acton до бита (эталоны -
`tests/test_escrow_address.py`).

### `read_escrow(client, address) → EscrowData`

Читает get-метод `get_escrow_data` через toncenter (бесплатно, но расходует лимит запросов).

| Поле | Значение |
|---|---|
| `state` | 0-5 (см. выше) |
| `failed_transfers` | биты сорвавшихся переводов: 1 - выплата, 2 - комиссия, 4 - возврат |
| `emergency_at` | аварийный срок, unix-время |
| `deal_id` | UUID сделки как число |
| `amount`, `fee_amount`, `payout_amount` | депозит, комиссия, выплата - минимальные единицы |
| `fee_bps_or_cap` | v2 - `feeBps`, v3 - потолок аварийного срока (версия - по хешу кода) |
| `terms_hash` | отпечаток условий как число |
| `jetton_wallet` | USDT-ячейка сейфа; `None`, пока минтер не ответил |
| `customer`, `executor`, `fee_wallet`, `operator`, `arbiter`, `jetton_minter` | адреса |

**Ошибки:** `RunGetMethodError` (контракта нет / чужой код), сетевые ошибки, `EscrowReadError` (неожиданный стек).

### `enqueue(db, deal_id, kind, params=None) → ChainOperation`

Ставит поручение воркеру (`status = "pending"`). Вызывать в той же транзакции, что и смену статуса. Уникальный
индекс: одно незавершённое поручение вида на сделку.

**Поля поручения:** `kind` (`deploy`, `cancel`, `release`, `refund`, `extend_emergency`, `withdraw_ton`,
`confirm_deposit`, `return_to_customer`, `retry_payout` / `retry_fee` / `retry_refund`, `relay_deposit`, `gas_topup`,
`faucet`), `params`, `status` (`pending` → `sending` → `done` / `failed` / `skipped`), `attempts`, `last_error`,
`result` (код итога, например `ok`, `funded_first`, `escrow_closed`, `no_funds`), `msg_hash`, `sent_at`.

### `enqueue_cancel(db, deal_id) → "deploy_skipped" | "cancel_enqueued"`

Отмена сделки с сейфом: деплой ещё не отправлялся - снимает его (`deploy_skipped`, газ не тратится); иначе ставит
`cancel` (`cancel_enqueued`), который воркер выполнит после деплоя.

### `ensure_emergency(db, deal, deadline) → bool`

Инвариант: аварийный срок сейфа ≥ самый поздний срок сделки + 30 дней. Поднимает `deal.emergency_target` ("табличка
с целью") и ставит `extend_emergency`, если такого поручения ещё нет; воркер в момент отправки берёт самую свежую
цель. Не поднимает выше `emergency_cap` - тогда цель = потолок и инцидент `emergency_cap_reached`.
**Возвращает** `True`, если цель выросла. Вызывать при сдаче работы, продлениях, доработке, "Деньги внесены", споре.

## Депозит (`deposit.py`, `ton_proof.py`)

### `verify_ton_proof(p, *, expected_network, allowed_domains, now, tg_public_key_getter=None) → Address`

Полная проверка доказательства владения кошельком: адрес = хеш `state_init`, публичный ключ из `state_init` по
известному коду кошелька (W5R1, V4R2, V3R2; кошелёк Telegram - через get-метод), сеть, домен, окно ±10 мин, подпись
Ed25519. **Возвращает** адрес кошелька. **Ошибки:** `TonProofError(код)` → `400 wallet_proof_<код>`
(`address_mismatch`, `bad_proof`, `unsupported_wallet`, …). Одноразовый payload списывает эндпоинт после проверки.

### `build_deposit_request(*, amount, escrow, customer, customer_jetton_wallet, response, network, now, value) → dict`

Запрос для TON Connect (`signMessage` для курьера, `sendTransaction` для своего перевода): один перевод jetton из
USDT-ячейки плательщика в сейф. Срок годности чека зашит в `query_id` (кошельки ставят `valid_until` "бессрочно").

**Возвращает:** `validUntil` (+5 мин на подтверждение в кошельке), `network` (`-3` testnet / `-239` mainnet), `from`
(raw-адрес плательщика), `messages[0]` = `{address - USDT-ячейка (bounceable), amount - TON к переводу (0,3 курьер /
0,1 свой перевод), payload - тело перевода jetton, base64 BoC}`.

### `inspect_signed(internal_boc_b64) → SignedDeposit`

Разбирает ответ `signMessage` (только читает; ошибка формата - `DepositError("deposit_bad_signed")`).

**Поля:** `dest` (кошелёк плательщика), `bounce`, `value`, `has_init` (кошелёк ещё не создан - его `init` внутри),
`wallet_id`, `valid_until`, `seqno`, `signing_hash`, `signature`, `actions` (список действий кошелька с разобранным
переводом jetton), `has_other_actions`, `init_code_hash`, `init_public_key`, `init_hash`.

### `check_signed(sd, *, customer, customer_jetton_wallet, escrow, amount, public_key, now) → None`

Курьер везёт только "правильный чек": ровно одно действие, из USDT-ячейки плательщика, ровно сумма сделки, в сейф
этой сделки, достаточный `forward_ton_amount`, срок не вышел, подпись Ed25519 ключом кошелька.
**Ошибки:** `DepositError` - `deposit_wrong_wallet`, `deposit_wrong_content`, `deposit_expired`,
`deposit_no_public_key`, `deposit_bad_signature`.

### `relay_precheck(…) → str | None` и `topup_precheck(…) → str | None`

Чистые функции воркера перед доставкой чека / отправкой TON на газ. `None` - можно; иначе код итога поручения.
`relay_precheck`: `not_awaiting` (сделка не ждёт депозит), `stale_signature` (seqno кошелька изменился), `no_funds`
(USDT меньше суммы), `expired`. `topup_precheck`: `not_awaiting`, `no_funds`, `not_needed` (своих TON хватает).

## Воркер (`worker.py`, `safety.py`, `trust.py`)

### `process(client, wallet, op) → bool`

Обработка одного поручения. Порядок: прочитать сейф → результат уже есть (`is_done`) - `done` без отправки (главная
защита от двойной отправки) → отправлялось меньше 180 сек. назад - ждать (сообщение может быть в пути) → проверки
вида (выплата: AML перед выплатой, `review_hold`; деньги: `safety_blocked`) → `sending`, `attempts + 1`, commit
**до** отправки → отправить → `finish`. После 3 попыток - `failed` и инцидент `operation_failed`.
**Возвращает** `True`, если что-то сделано (можно сразу брать следующее), `False` - поручение ждёт.

### `next_operation() → tuple | None`

Самое старое незавершённое поручение с учётом паузы (`safety.runnable`): `(id, deal_id, kind, params, status,
sent_at, attempts)` или `None`.

### `is_done(kind, data, params, balance, jetton_balance=None) → bool`

Нужный результат уже в блокчейне: `deploy` - сейф не INITIALIZING; `cancel` - CANCELLED / REFUNDED; `release` -
RELEASED; `refund` - REFUNDED; `extend_emergency` - срок в сейфе ≥ нужного; `confirm_deposit` - FUNDED; переводы из
ячейки - баланс опустился до `params.expect_left`; `withdraw_ton` - остаток ≤ запаса.

### `finish(op_id, deal_id, kind, data, result, params=None) → None`

В одной транзакции: поручение `done`, зеркало `escrow_state`, переход сделки (`completed` / `refunded` / `cancelled`
и т. п.), событие журнала, следующее поручение (`withdraw_ton`, новый `extend_emergency` при выросшей цели),
`pg_notify('deal_updated')`; после commit - сообщения бота. Особый случай: `cancel`, а сейф уже FUNDED
(депозит обогнал отмену) → сделка `refunding` + поручение `refund`, итог `funded_first`.

### `safety.gate(db, *, op_id, deal_id, kind, units, now=None) → (verdict, breach)`

Проверка прямо перед отправкой денег. `(None, None)` - можно; `("paused", None)` - пауза выплат;
`("limit", breach)` - сработал предохранитель: пауза включена здесь же, открыт инцидент `safety_limit`.
`breach`: `window` (`hour` / `day`), `what` (`count` / `usdt`), `value` (каким стало бы значение), `limit` - строки. Обёртка воркера -
`safety_blocked(…) → bool`.

### `safety.effective_limits(db, now=None) → dict`

Действующие лимиты предохранителя: `{"hour": {"count", "units"}, "day": {"count", "units"}}` (`units` - сумма
в минимальных единицах USDT), каждый =
max(минимум из настроек, коэффициент × пик прошлых часов/суток за 7 дней).

### `trust.payout_review_reasons(db, deal, now=None) → list[dict]`

Причины задержать выплату до подтверждения человеком; пусто - выплата идёт сразу. Каждая причина -
`{"code": …, …параметры}`: `amount` (`payout`, `limit`), `fast_cycle` (`minutes`), `same_pair` (`count`, `limit`),
`new_busy` (`days`, `count`), `wallet_change` (`hours`), `lost_disputes` (`count`), `prohibited_words`
(`categories`), `aml` (`level`, `contexts`; только в режиме `enforce`). Пороги - переменные окружения.
Вызывается перед **первой** отправкой `release`; `review_hold` при причинах помечает поручение `review = "required"`
и открывает инцидент `payout_review`.

## Наблюдатель (`watcher.py`)

### `awaiting_action(amount, jetton_balance) → "confirm" | "return" | None`

Сейф ждёт депозит, уведомления не было, в USDT-ячейке деньги: ровно сумма - `confirm` (поручение
`confirm_deposit`), другая сумма - `return` (`return_to_customer`), пусто - `None`.

### `closed_actions(state, flags, amount, payout, fee, jetton_balance) → list[str]`

Закрытый сейф, в ячейке деньги: сначала повторы переводов, отмеченных флагами сейфа (`retry_payout`, `retry_fee`,
`retry_refund`), если денег на них хватает; иначе остаток - `return` (отменённый / возвращённый сейф) или `incident`
(выплаченный сейф → `funds_after_release`, решает владелец).

### `stable(deal_id, key, now=None) → bool`

Условие наблюдается дольше 3 минут? Первое наблюдение запоминается. Защита от денег "в пути": ни одно
автоматическое действие наблюдателя не выполняется по одному замеру.

### `emergency_moved(escrow_at, target, known) → bool`

Аварийный срок в сейфе позже всего, что ставила платформа (больше чем на 60 сек.) - признак кражи ключа оператора
или арбитра → инцидент `emergency_moved`.

### `confirm_deposit(deal_id, data) → None`

Сейф FUNDED, сделка ещё `accepted` → под блокировкой с перепроверкой: сверка суммы, `funded`, событие
`deposit_confirmed`, `start_work_clock`, сигнал экранам, сообщения бота.

## AML (`aml.py`, `aml_flow.py`)

### `aml.check_address(db, address, *, context, deal_id=None, telegram_id=None, amount_units=None, fresh=False) → AmlResult`

Проверка адреса: TonAPI (`is_scam` аккаунта и источники USDT), наш чёрный / белый список, список OFAC, "новый
кошелёк". `fresh=False` - можно взять свежий результат из кэша (green - 7 дней, yellow / red - сутки, unknown не
кэшируется); списки и "новый кошелёк" пересчитываются всегда. Настоящая проверка пишется строкой в `aml_checks`.
`context`: `binding`, `accept`, `deposit`, `payout`, `manual`.

**`AmlResult`:** `address` (raw), `level` (`green` / `yellow` / `red` / `unknown`), `findings` - список
`{code, level, details}` (`scam_flag`, `blocklist`, `allowlist`, `sanctions`, `source_sanctions`, `source_scam`,
`source_blocklist`, `new_wallet`, `source_unavailable`), `cached`, `check_id`. Ничего не блокирует - решают места
вызова по `aml.enforced()`.

### `aml.decide(findings, *, failed, list_kind) → (level, findings)`

Итоговый уровень: белый список → `green` (находки остаются); чёрный → `red`; дальше `red` > `yellow` > `unknown`
(источник не ответил) > `green`.

### `aml_flow.run_screen(session_factory, deal_id, context) → dict | None`

Проверить сделку в месте `context` (`accept` - обе стороны, `deposit` - настоящие отправители USDT, `payout` -
исполнитель заново) и записать итог в `deals.aml[context]`, открыть `aml_red` / `aml_yellow` / `aml_unavailable`.
Внешние запросы - без блокировки сделки. **Возвращает** итог `{at, level, items: [{role, address, display, level,
codes, findings, check_id, cached}]}` или `None` (ошибка не роняет вызывающего).

## Инциденты и проверки

### `incidents.raise_incident(db, kind, deal_id=None, details=None) → (Incident, created)`

Открыть инцидент или отметить повтор: одна открытая строка на "сделка + вид", повтор увеличивает `seen_count`
и `last_seen_at`. `created` - `True`, если строка новая. `record_auto(…)` - запись "система справилась сама" (сразу
закрыта, `resolved_by = None`); `resolve_open(db, kind, deal_id, note) → bool` - закрыть, когда проблема исчезла.

### `prohibited.scan_terms(title, description, criteria, brief=None) → list[dict]`

Подозрительные слова в условиях: `[{field: "title" | "description" | "criteria" | "brief", index (номер критерия),
category, match}]`. `incident_kind(findings)` → `prohibited_words_severe` (есть тяжёлая категория),
`prohibited_words` или `None`. Ничего не блокирует: только инцидент для человека.

### `heartbeat.health(db) → dict`

Для `GET /api/health`: `{"ok": bool, "services": {"backend" | "worker" | "watcher": {"age_seconds", "ok"}},
"backup": {"age_minutes", "offsite"}}`. Эндпоинт отвечает `503`, если `ok = false` или база недоступна.

### `startup_guard.startup_problems(*, env, require_wallets, chain_mode, network) → list[str]`

Опасные сочетания настроек; непустой список - служба не стартует (`check_startup` печатает причины и выходит).

### `links.has_link(text) → bool`

Есть ли в тексте ссылка (`http(s)://`, `www.`, `t.me/`, "слово.зона" из списка зон). Та же логика -
во фронте `lib/links.js`, случаи проверок совпадают.

## Рост

### `sources.parse_start_param(param) → dict` и `apply_first_source(db, user, param)`

Разбор параметра ссылки запуска: `{kind: "direct" | "ref" | "deal" | "invite" | "passport" | "other", label,
deal_id, invite_code, passport_code}`. `apply_first_source` вызывается только при создании пользователя и пишет
`users.source`, `source_label`, `source_deal_id`, `referred_by` (кто привёл), `source_at`.

### `passport.compute_facts(db, user) → dict`

Факты паспорта сделок (только сделки, где деньги прошли через сейф): `completed`, `as_executor`, `as_customer`,
`counterparties` (разных людей), `on_time_pct` (или `None`, если сдач нет), `on_time_base`, `refunded_as_executor`,
`disputes`, `disputes_lost`, `disputes_open`, `member_since`. Кэш 60 сек. - `facts_for`.

### `services.order_problem(service, client_id, counts, client_pending, client_pending_here) → str | None`

Можно ли клиенту заказать услугу. `None` - можно; иначе `service_closed`, `service_paused`, `service_outdated`,
`service_self`, `service_order_pending`, `service_order_limit`, `service_queue_full`, `service_busy`.
