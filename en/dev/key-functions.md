# Key backend functions

Not every function (there are hundreds), only the ones the main flows pass through: what each does, who calls it,
what it returns and what must not be broken. Details are in each function's docstring. FastAPI documents the
endpoints with request and response schemas itself: `/docs` on the **dev stand** (disabled in production).

Common conventions:

- **Amounts** in calculations are integer minimal USDT units (`1 USDT = 1 000 000`); in the API and messages they are
  strings (`"37.37"`); `float` is never used.
- **The caller commits** unless stated otherwise: functions change objects in the session, and the status change, the
  log event and the worker task are committed in one transaction.
- **Safe states** (`escrow_state`, `EscrowData.state`): `0` INITIALIZING, `1` AWAITING_DEPOSIT, `2` FUNDED,
  `3` RELEASED, `4` REFUNDED, `5` CANCELLED.

## Login and deals (`main.py`, `security.py`)

### `validate_init_data(init_data, max_age=86400) → dict`

`security.py`. Verifies the Telegram initData signature (HMAC per the spec) and the age of `auth_date`.

**Returns** the Telegram user object: `id`, `first_name`, `last_name`, `username`, `language_code`, `photo_url`
(whatever Telegram sent) + `_start_param` - the launch link parameter (`deal_…`, `ref_…`, `invite_…`, `passport_…`) or
`None`.
**Errors:** `ValueError` - `Missing hash`, `Invalid signature`, `initData expired`, `No user in initData`, `Bot token
not configured`. The `verify_telegram_init_data` dependency turns them into `401`, and a rate-limit hit into
`429 rate_limited` with `Retry-After`.

### `upsert_user(db, user_data) → User`

Creates or updates a user from initData (name, username, photo, Telegram language). For a new user records the first
source (`apply_first_source`) and the activity mark. Calls `flush()`, **not** `commit()` - otherwise a deal lock taken
earlier in the same request would be released.

### `get_deal_locked(db, deal_id) → Deal`

Loads a deal with a row lock (`SELECT … FOR UPDATE`) until the end of the transaction; relations via `selectinload`
(not `joinedload`: Postgres does not lock the nullable side of an outer join). No deal → `404`. The system variant
without HTTP is `deal_state.load_deal_locked` (returns `None`).

### `build_deal(db, *, created_by, creator_id, title, …, payout, fee, …) → Deal`

Shared construction of a new deal for "Create a deal" and a service order. Takes a number from `deal_number_seq`,
computes the terms fingerprint **before** insertion and returns a `Deal` object (not yet added to the session).

**Result fields:** `id` (UUID4), `number`, terms (`title`, `description`, `acceptance_criteria`, `delivery_fields`,
`attachment`, `customer_brief`, `customer_attachment`), `amount` = deposit (`payout + fee`), `fee_amount` (exact fee),
`fee_bps`, `work_days`, `terms_version` (current, 7), `terms_hash`, `created_by` (`customer` / `executor`),
`customer_id` / `executor_id` (the other party may be `None`), `status = "created"`.

### `deal_action(deal_id, action, payload) → {"success": true, "status": "<status>"}`

The `POST /api/deals/{id}/{action}` endpoint - **all** party and arbiter actions. Order: the rule from `TRANSITIONS`
(role, from which statuses, to which status, who to notify) → lock the deal → check the role (`creator` / `invitee` map
to `customer` / `executor` by `created_by`; a party never gets the arbiter role) → action-specific checks → transition,
log event, worker task in one transaction → notifications after commit.

**Body** (`DealActionPayload`): `terms_hash` (request, accept), `days` (extensions, revision, review), `reason`,
`work` (submit: `text`, `fields`, `extra_links`), `text` + `links` (statement, ask_question), `addressee`
(`customer` / `executor` / `both`), `arbiter_id` (assign_case).
**Returns** the new status; for actions without a status change (extension, statement, question) - the current one.
**Common errors:** `403 Not allowed for your role`, `409 Action '…' is not allowed in status '…'`,
`400 terms_consent_required`, `409 terms_mismatch`, `400 wallet_required`, `409 active_deals_limit`,
`409 customer_unpaid_limit` / `customer_cooldown` / `deploy_daily_limit` (SEC-04), `409 statement_limit`,
`409 revision_limit`, `403 not_your_case`, `409 case_taken`.

### `open_dispute(db, deal, now, opened_by) → None`

Moves the deal into a dispute: review deadline = now + 30 days, `ensure_emergency(deadline)` raises the safe's
emergency deadline to at least "now + 60 days", clears an extension request and a refund demand, the case is free.
`opened_by`: `customer` / `executor` / `staff` (a rejected payout review). The caller sends the arbiter notifications.

### `deposit_payer(db, deal, user_id, payer) → Address`

Which wallet the deposit comes from: the deal wallet (default) or a wallet currently verified in the profile
(ton_proof). The refund address in the safe does not change.
**Errors:** `409 deposit_wallet_not_verified` (someone else's or unverified), `400 deposit_wallet_invalid`.

### `timeouts_loop()`

A web API background task, once a minute: expired deposit window → cancellation (+ `Cancel` to the safe); reminders
about the work, "Start", acceptance, "Take the money back" and dispute review deadlines; auto-acceptance after 7 days
→ `releasing`; 48 h without an answer to a refund demand → `refunding`; the emergency-deadline alarm for disputed deals;
the "Control" summary; heartbeat and backup checks, an online sample every 5 minutes. Each operation re-locks the deal
and re-checks the condition - a repeat is safe.

## State and deadlines (`deal_state.py`)

### `system_transition(db, deal, action, to_status, details=None)`

A transition on behalf of the system: changes `status`, `status_changed_at` and writes a log event with
`actor_id = None`, `actor_role = "system"`. Its pair `system_event(db, deal, action, details)` - an event without a
status change.

### `start_work_clock(deal, now) → None`

Called on "Funded": `work_deadline` = now + `work_days`, `start_deadline` = now + 24 h. Reminders already "due" at
start are marked as sent.

### `extend_work_deadline(deal, days, now) → datetime`

Extends the work deadline by `days`; if it has already passed - from "now". **Returns** the new `work_deadline`.

### `reminder_stage(deadline, now) → int` and `start_stage(deadline, now) → int`

Which reminder is due now. `reminder_stage` (work deadline): `0` - too early, `1` - under 3 days, `2` - under a day,
`3` - passed. `start_stage` ("Start" deadline): `0` - too early, `1` - ≤ 6 h left, `2` - passed. The timeout loop sends
only the latest due reminder.

## Money and terms (`money.py`, `terms.py`)

### `fee_on_top(payout, fee_bps) → Decimal`

The fee on top of the executor amount. The amount must be a whole number of USDT, otherwise
`MoneyError("amount_not_integer")`. `fee_on_top(Decimal("37"), 100)` → `Decimal("0.37")`.

### `deal_money(deal) → (deposit, fee, payout)`

The single money calculation of a deal, **in minimal units**, exactly as the safe computes it. Works for both models:
fee on top (`deal.fee_amount` set) and the old "out of the amount" (`fee_amount = None` → `deposit × fee_bps // 10000`).
Example: deposit 37.37 → `(37370000, 370000, 37000000)`. As strings - `split_deal(deal)` → `(fee, payout)`; formatting -
`fmt_units(units)` → `"37.37"`.

### `canonical_terms(*, …, version=TERMS_FORMAT_VERSION) → dict` and `compute_terms_hash(terms) → str`

The canonical terms set for the fingerprint. Versions: v1-v2 - the creator is always the customer; v3 - `created_by`
and `creator_telegram_id`; v4 - + terms file; v5 - exact fee (`amount_units` - deposit, `fee_units`, `payout_units`);
v6 - + order description; v7 - + client's terms file. Old deals are computed by their own version
(`deals.terms_version`). `compute_terms_hash` - SHA-256 (hex, 64 chars) of JSON with sorted keys, no spaces, UTF-8.
**An existing version's format must never change** - only a new version.

## The deal safe (`chain/deal_escrow.py`, `chain/escrow_contract.py`, `chain/escrow_reader.py`)

### `prepare_escrow(deal, now=None) → str`

On "Accept": writes the safe version (`escrow_version`, currently `0.3.0`), the emergency deadline (`emergency_at` =
now + 12 h 15 min deposit window + work days + 30 days), its cap (`emergency_cap` = deadline + 1 year) and the safe
address into the deal. **Returns** the raw address (`0:…`), also in `deal.escrow_address`.

### `escrow_init_for_deal(deal) → EscrowInit`

The safe's initial data from the deal, by its version (v3 - exact fee from `deal_money`, v2 - `fee_bps`). Needed for
the address and the deploy; before deploying, the worker rebuilds the data and checks the address. No `emergency_at` →
`DealEscrowError("emergency_at_missing")`.

**`EscrowInit` fields:** `version`, `deal_id` (UUID as a 128-bit number), `emergency_at`, `amount` (deposit), `fee`
(v3) / `fee_bps` (v2), `emergency_cap` (0 - set by the contract), `terms_hash` (256-bit number), `customer`,
`executor`, `fee_wallet`, `operator`, `arbiter`, `jetton_minter`.

### `escrow_address(init, workchain=0) → Address`

The future safe's address = the StateInit hash (code + initial data). Matches Acton bit for bit (golden values -
`tests/test_escrow_address.py`).

### `read_escrow(client, address) → EscrowData`

Reads the `get_escrow_data` get-method through toncenter (free, but uses the request limit).

| Field | Meaning |
|---|---|
| `state` | 0-5 (see above) |
| `failed_transfers` | bits of failed transfers: 1 - payout, 2 - fee, 4 - refund |
| `emergency_at` | emergency deadline, unix time |
| `deal_id` | deal UUID as a number |
| `amount`, `fee_amount`, `payout_amount` | deposit, fee, payout - minimal units |
| `fee_bps_or_cap` | v2 - `feeBps`, v3 - emergency deadline cap (the version is known from the code hash) |
| `terms_hash` | terms fingerprint as a number |
| `jetton_wallet` | the safe's USDT cell; `None` until the minter answers |
| `customer`, `executor`, `fee_wallet`, `operator`, `arbiter`, `jetton_minter` | addresses |

**Errors:** `RunGetMethodError` (no contract / foreign code), network errors, `EscrowReadError` (unexpected stack).

### `enqueue(db, deal_id, kind, params=None) → ChainOperation`

Queues a worker task (`status = "pending"`). Call it in the same transaction as the status change. A unique index:
one unfinished task of a kind per deal.

**Task fields:** `kind` (`deploy`, `cancel`, `release`, `refund`, `extend_emergency`, `withdraw_ton`, `confirm_deposit`,
`return_to_customer`, `retry_payout` / `retry_fee` / `retry_refund`, `relay_deposit`, `gas_topup`, `faucet`), `params`,
`status` (`pending` → `sending` → `done` / `failed` / `skipped`), `attempts`, `last_error`, `result` (outcome code,
e.g. `ok`, `funded_first`, `escrow_closed`, `no_funds`), `msg_hash`, `sent_at`.

### `enqueue_cancel(db, deal_id) → "deploy_skipped" | "cancel_enqueued"`

Cancelling a deal with a safe: if the deploy has not been sent yet, it is dropped (`deploy_skipped`, no gas spent);
otherwise a `cancel` is queued (`cancel_enqueued`), which the worker runs after the deploy.

### `ensure_emergency(db, deal, deadline) → bool`

Invariant: the safe's emergency deadline ≥ the latest deal deadline + 30 days. Raises `deal.emergency_target` (the
"target sign") and queues `extend_emergency` if no such task is pending; at send time the worker takes the latest
target. Never goes above `emergency_cap` - then target = cap and an `emergency_cap_reached` incident.
**Returns** `True` if the target grew. Call it on work submission, extensions, revision, "Funded", dispute.

## Deposit (`deposit.py`, `ton_proof.py`)

### `verify_ton_proof(p, *, expected_network, allowed_domains, now, tg_public_key_getter=None) → Address`

Full check of a wallet ownership proof: address = hash of `state_init`, public key from `state_init` by known wallet
code (W5R1, V4R2, V3R2; the Telegram wallet - via a get-method), network, domain, ±10 min window, Ed25519 signature.
**Returns** the wallet address. **Errors:** `TonProofError(code)` → `400 wallet_proof_<code>` (`address_mismatch`,
`bad_proof`, `unsupported_wallet`, …). The endpoint consumes the one-time payload after the check.

### `build_deposit_request(*, amount, escrow, customer, customer_jetton_wallet, response, network, now, value) → dict`

A TON Connect request (`signMessage` for the courier, `sendTransaction` for a self-send): one jetton transfer from the
payer's USDT cell into the safe. The cheque's expiry is encoded in `query_id` (wallets set `valid_until` to "never").

**Returns:** `validUntil` (+5 min to confirm in the wallet), `network` (`-3` testnet / `-239` mainnet), `from` (the
payer's raw address), `messages[0]` = `{address - the USDT cell (bounceable), amount - TON to attach (0.3 courier /
0.1 self-send), payload - jetton transfer body, base64 BoC}`.

### `inspect_signed(internal_boc_b64) → SignedDeposit`

Parses the `signMessage` response (read only; a format error - `DepositError("deposit_bad_signed")`).

**Fields:** `dest` (the payer's wallet), `bounce`, `value`, `has_init` (the wallet is not deployed yet - its `init` is
inside), `wallet_id`, `valid_until`, `seqno`, `signing_hash`, `signature`, `actions` (the wallet's actions with the
parsed jetton transfer), `has_other_actions`, `init_code_hash`, `init_public_key`, `init_hash`.

### `check_signed(sd, *, customer, customer_jetton_wallet, escrow, amount, public_key, now) → None`

The courier carries only a "correct cheque": exactly one action, from the payer's USDT cell, exactly the deal amount,
into this deal's safe, enough `forward_ton_amount`, not expired, Ed25519 signature by the wallet key.
**Errors:** `DepositError` - `deposit_wrong_wallet`, `deposit_wrong_content`, `deposit_expired`,
`deposit_no_public_key`, `deposit_bad_signature`.

### `relay_precheck(…) → str | None` and `topup_precheck(…) → str | None`

Pure worker functions run before delivering a cheque / sending TON for gas. `None` - go ahead; otherwise the task's
outcome code. `relay_precheck`: `not_awaiting` (the deal is not awaiting a deposit), `stale_signature` (the wallet seqno
changed), `no_funds` (less USDT than the amount), `expired`. `topup_precheck`: `not_awaiting`, `no_funds`,
`not_needed` (own TON is enough).

## Worker (`worker.py`, `safety.py`, `trust.py`)

### `process(client, wallet, op) → bool`

Handles one task. Order: read the safe → the result is already there (`is_done`) - `done` without sending (the main
protection against double sends) → sent less than 180 s ago - wait (the message may be in flight) → kind-specific
checks (payout: AML before payout, `review_hold`; money: `safety_blocked`) → `sending`, `attempts + 1`, commit
**before** sending → send → `finish`. After 3 attempts - `failed` and an `operation_failed` incident.
**Returns** `True` if something was done (take the next one right away), `False` - the task waits.

### `next_operation() → tuple | None`

The oldest unfinished task, respecting the pause (`safety.runnable`): `(id, deal_id, kind, params, status, sent_at,
attempts)` or `None`.

### `is_done(kind, data, params, balance, jetton_balance=None) → bool`

The required result is already on-chain: `deploy` - the safe is not INITIALIZING; `cancel` - CANCELLED / REFUNDED;
`release` - RELEASED; `refund` - REFUNDED; `extend_emergency` - the safe's deadline ≥ the required one;
`confirm_deposit` - FUNDED; transfers out of the cell - the balance dropped to `params.expect_left`; `withdraw_ton` -
the remainder ≤ the reserve.

### `finish(op_id, deal_id, kind, data, result, params=None) → None`

In one transaction: the task `done`, the `escrow_state` mirror, the deal transition (`completed` / `refunded` /
`cancelled` etc.), the log event, the next task (`withdraw_ton`, a new `extend_emergency` if the target grew),
`pg_notify('deal_updated')`; after commit - bot messages. Special case: `cancel` while the safe is already FUNDED
(the deposit beat the cancellation) → deal `refunding` + a `refund` task, outcome `funded_first`.

### `safety.gate(db, *, op_id, deal_id, kind, units, now=None) → (verdict, breach)`

The check right before sending money. `(None, None)` - go ahead; `("paused", None)` - payout pause;
`("limit", breach)` - the circuit breaker tripped: the pause is switched on right here and a `safety_limit` incident
is opened. `breach`: `window` (`hour` / `day`), `what` (`count` / `usdt`), `value` (what it would become), `limit` -
strings. The worker wrapper is `safety_blocked(…) → bool`.

### `safety.effective_limits(db, now=None) → dict`

The current circuit-breaker limits: `{"hour": {"count", "units"}, "day": {"count", "units"}}` (`units` - amount in
minimal USDT units), each = max(the configured minimum, factor × the peak of past hours/days over 7 days).

### `trust.payout_review_reasons(db, deal, now=None) → list[dict]`

Reasons to hold a payout until a human confirms; empty - the payout goes at once. Each reason is
`{"code": …, …parameters}`: `amount` (`payout`, `limit`), `fast_cycle` (`minutes`), `same_pair` (`count`, `limit`),
`new_busy` (`days`, `count`), `wallet_change` (`hours`), `lost_disputes` (`count`), `prohibited_words`
(`categories`), `aml` (`level`, `contexts`; only in `enforce` mode). Thresholds are environment variables. Called
before the **first** `release` send; with reasons present `review_hold` marks the task `review = "required"` and opens
a `payout_review` incident.

## Watcher (`watcher.py`)

### `awaiting_action(amount, jetton_balance) → "confirm" | "return" | None`

The safe awaits a deposit, there was no notification, the USDT cell holds money: exactly the amount - `confirm`
(a `confirm_deposit` task), another amount - `return` (`return_to_customer`), empty - `None`.

### `closed_actions(state, flags, amount, payout, fee, jetton_balance) → list[str]`

A closed safe with money in the cell: first, retries of transfers flagged by the safe (`retry_payout`, `retry_fee`,
`retry_refund`) if there is enough money for them; otherwise the remainder - `return` (cancelled / refunded safe) or
`incident` (paid-out safe → `funds_after_release`, the owner decides).

### `stable(deal_id, key, now=None) → bool`

Has the condition been observed for more than 3 minutes? The first observation is remembered. Protection against
money "in flight": no automatic watcher action runs on a single reading.

### `emergency_moved(escrow_at, target, known) → bool`

The safe's emergency deadline is later than anything the platform set (by more than 60 s) - a sign of a stolen
operator or arbiter key → an `emergency_moved` incident.

### `confirm_deposit(deal_id, data) → None`

The safe is FUNDED, the deal still `accepted` → under a lock with a re-check: amount check, `funded`,
a `deposit_confirmed` event, `start_work_clock`, a screen signal, bot messages.

## AML (`aml.py`, `aml_flow.py`)

### `aml.check_address(db, address, *, context, deal_id=None, telegram_id=None, amount_units=None, fresh=False) → AmlResult`

Address check: TonAPI (account `is_scam` and USDT sources), our block / allow lists, the OFAC list, "new wallet".
`fresh=False` - a fresh cached result may be used (green - 7 days, yellow / red - a day, unknown is not cached); lists
and "new wallet" are always recomputed. A real check is written as a row in `aml_checks`. `context`: `binding`,
`accept`, `deposit`, `payout`, `manual`.

**`AmlResult`:** `address` (raw), `level` (`green` / `yellow` / `red` / `unknown`), `findings` - a list of
`{code, level, details}` (`scam_flag`, `blocklist`, `allowlist`, `sanctions`, `source_sanctions`, `source_scam`,
`source_blocklist`, `new_wallet`, `source_unavailable`), `cached`, `check_id`. It blocks nothing - the call sites decide
by `aml.enforced()`.

### `aml.decide(findings, *, failed, list_kind) → (level, findings)`

The final level: allow list → `green` (findings stay visible); block list → `red`; then `red` > `yellow` > `unknown`
(a source did not answer) > `green`.

### `aml_flow.run_screen(session_factory, deal_id, context) → dict | None`

Checks a deal at `context` (`accept` - both parties, `deposit` - the real USDT senders, `payout` - the executor again)
and writes the result into `deals.aml[context]`, opening `aml_red` / `aml_yellow` / `aml_unavailable`. External
requests run without locking the deal. **Returns** the result `{at, level, items: [{role, address, display, level,
codes, findings, check_id, cached}]}` or `None` (an error does not crash the caller).

## Incidents and checks

### `incidents.raise_incident(db, kind, deal_id=None, details=None) → (Incident, created)`

Opens an incident or records a repeat: one open row per "deal + kind", a repeat increments `seen_count` and
`last_seen_at`. `created` is `True` if the row is new. `record_auto(…)` - a "the system handled it" record (closed
immediately, `resolved_by = None`); `resolve_open(db, kind, deal_id, note) → bool` - close when the problem is gone.

### `prohibited.scan_terms(title, description, criteria, brief=None) → list[dict]`

Suspicious words in the terms: `[{field: "title" | "description" | "criteria" | "brief", index (criterion number),
category, match}]`. `incident_kind(findings)` → `prohibited_words_severe` (a severe category is present),
`prohibited_words` or `None`. Blocks nothing: only an incident for a human.

### `heartbeat.health(db) → dict`

For `GET /api/health`: `{"ok": bool, "services": {"backend" | "worker" | "watcher": {"age_seconds", "ok"}},
"backup": {"age_minutes", "offsite"}}`. The endpoint returns `503` if `ok = false` or the database is unreachable.

### `startup_guard.startup_problems(*, env, require_wallets, chain_mode, network) → list[str]`

Dangerous setting combinations; a non-empty list means the service does not start (`check_startup` prints the reasons
and exits).

### `links.has_link(text) → bool`

Whether the text contains a link (`http(s)://`, `www.`, `t.me/`, "word.tld" from a list of TLDs). The same logic is in
the front end's `lib/links.js`, with identical test cases.

## Growth

### `sources.parse_start_param(param) → dict` and `apply_first_source(db, user, param)`

Parses the launch link parameter: `{kind: "direct" | "ref" | "deal" | "invite" | "passport" | "other", label,
deal_id, invite_code, passport_code}`. `apply_first_source` is called only when a user is created and writes
`users.source`, `source_label`, `source_deal_id`, `referred_by` (who brought them), `source_at`.

### `passport.compute_facts(db, user) → dict`

Deal passport facts (only deals where money went through a safe): `completed`, `as_executor`, `as_customer`,
`counterparties` (distinct people), `on_time_pct` (or `None` without deliveries), `on_time_base`,
`refunded_as_executor`, `disputes`, `disputes_lost`, `disputes_open`, `member_since`. A 60-second cache - `facts_for`.

### `services.order_problem(service, client_id, counts, client_pending, client_pending_here) → str | None`

Whether a client may order a service. `None` - yes; otherwise `service_closed`, `service_paused`, `service_outdated`,
`service_self`, `service_order_pending`, `service_order_limit`, `service_queue_full`, `service_busy`.
