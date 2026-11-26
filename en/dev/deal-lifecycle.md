# Deal lifecycle

## Statuses

```
created → requested → accepted → funded → in_progress → submitted → releasing → completed
   ▲          │           │                    │  ▲          │
   └─decline──┘           └─ cancel / 12 h ─► cancelled      ├─ revision (≤ 2) ─► in_progress
                                                │            └─ 7 days of silence ─► releasing
                      refund_requested ◄────────┘ (deadline passed, refund request, 48 h)
            funded / in_progress / submitted ── dispute ──► disputed ──► releasing | refunding
            refunding → refunded
```

| Status | Meaning | Who sets it |
|---|---|---|
| `created` | created, waiting for a response | - |
| `requested` | the invitee responded, waiting for the creator's confirmation | a party |
| `accepted` | confirmed; the safe is being created / waiting for the deposit (12 h) | a party |
| `funded` | **money in the safe** (24 h to "Start work") | **the system only**, by reading the safe |
| `in_progress` | the executor is working | a party |
| `refund_requested` | the customer requested a refund after the deadline, 48 h to answer | a party |
| `submitted` | work delivered, 7 days to check | a party |
| `disputed` | dispute, the arbiter decides | a party |
| `releasing` / `refunding` | payout / refund task in progress | a party, the arbiter or the system |
| `completed` / `refunded` | the safe paid out / refunded | **the system only** |
| `cancelled` | cancelled before the deposit | a party or the system |

## Actions

All rules are the `TRANSITIONS` dict in `amber-api/app/main.py`: from which statuses, which role, to which status, whom to notify, the bot text key. One endpoint: `POST /api/deals/{id}/{action}`. Response codes: 403 - wrong role, 409 - invalid status, 400 - missing data.

| Action | Who | From | To |
|---|---|---|---|
| `request` | the invitee | created | requested (addressed deal - straight to accepted) |
| `accept` / `decline` | the creator | requested | accepted / created |
| `cancel` | the creator | created, requested, accepted | cancelled |
| `reject` | the addressee of an addressed deal | created | cancelled |
| `cancel_order` | the client of a service order | requested | cancelled |
| `start` | executor | funded | in_progress |
| `submit` | executor | in_progress, refund_requested | submitted |
| `approve` | customer | submitted | releasing |
| `revision` | customer | submitted | in_progress |
| `extend`, `approve_extension`, `decline_extension` | customer | funded, in_progress (+ refund_requested for `extend`) | - |
| `request_extension` | executor | funded, in_progress | - |
| `withdraw` | executor | funded, in_progress, refund_requested | refunding |
| `refund_not_started` | customer | funded, after 24 h | refunding |
| `request_refund` | customer | funded, in_progress, after the deadline | refund_requested |
| `accept_refund` / `object` | executor | refund_requested | refunding / disputed |
| `dispute` | either party | funded, in_progress, submitted | disputed |
| `statement` | either party | disputed | - |
| `take_case`, `assign_case`, `ask_question`, `extend_review` | arbiter | disputed | - |
| `resolve_release` / `resolve_refund` | the case's arbiter | disputed | releasing / refunding |

### Creator and invitee

Before the deposit the roles are "creator" and "invitee" (GROW-01). If the customer created the deal, the executor responds; if the executor created it (an "invoice"), the customer responds. `deal_action` maps them to customer/executor via `deals.created_by`. A party of a deal **always** gets the customer/executor role, even if they are an arbiter - so ruling on your own deal is impossible.

### Kinds of deals

- **Regular / "invoice"** - `created_by = customer | executor`.
- **Addressed** - `deals.addressed = true`; the invitee is known in advance (personal link `startapp=invite_<code>`), their response gives `accepted` right away.
- **Service order** - `deals.service_id`; the deal is created straight in `requested` (the client is the customer), a declined order is closed.

## Timers

The timeouts loop in the web API (every minute): deposit expired → `cancelled` (+ the safe's `Cancel`); reminders about the work deadline, "Start work" and acceptance; 7 days after delivery → auto-acceptance; 48 h on a refund request → refund; dispute review deadlines. Each operation re-locks the deal and re-checks the condition. After server downtime only the latest due reminder is sent.

In dev there is a "time machine" (`POST /api/dev/deals/{id}/shift`) - it moves the deal's deadlines back.

## Terms and fingerprint

The terms (title, description, criteria, delivery form, amounts, deadline, files…) are **immutable**: there is deliberately no edit endpoint. On creation a **fingerprint** `terms_hash` = SHA-256 of the canonical JSON of the terms is computed (`amber-api/app/terms.py`):

- `request` and `accept` require `{"terms_hash": "…"}` in the body - what the person was shown; missing → 400 `terms_consent_required`, mismatch → 409 `terms_mismatch`; the fingerprint goes into the log;
- the fingerprint is written into the safe (`termsHash`) - nobody, the platform included, can change the terms retroactively.

::: danger The format changes only with a new version
The canonical JSON must never be changed in place - old fingerprints would stop matching. Every change is a new `TERMS_FORMAT_VERSION`; a deal stores its `terms_version`, old deals are computed in their own format. The current version is **7** (v2 - delivery form, v3 - creator, v4 - PDF, v5 - fee on top, v6 - order description, v7 - client's PDF). Tests pin the old formats literally.
:::

Links in the title, description and criteria are forbidden (`amber-api/app/links.py`, `amber-app/app/lib/links.js` - one rule): content behind a link can be swapped. A detailed brief goes as a PDF: the file is stored in Telegram (the bot sends it to a private channel, we keep the `file_id`), and {name, size, SHA-256} are part of the terms.

## Log

`deal_events` - append-only: `actor_id`, `actor_role` (customer / executor / system / arbiter), `action`, `from_status`, `to_status`, `details`. Only keys from `PUBLIC_EVENT_DETAILS` are exposed. Names of former participants and arbiters are hidden from the parties.

## Money in the database

Amounts are whole minimal units only (USDT has 6 decimals), never floats. One place computes them, `amber-api/app/money.py`: `deal_money(deal)` → (deposit, fee, payout). `deals.amount` is the **deposit** (what is in the safe), `deals.fee_amount` is the exact fee (the "on top" model, contract 0.3.0); old deals have `fee_amount = NULL`, and the fee is derived from the amount via `fee_bps`.
