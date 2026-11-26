# Tasks, worker, watcher

Analogy: the waiter (web API) pins an order ticket for the kitchen at the same moment as writing down the order; the cook (worker) takes tickets one at a time; the guard (watcher) looks into the safes and reports what changed.

## The `chain_operations` task queue

`kind` - what to do, `params` - parameters, `status` - `pending → sending → done | failed | skipped`, `attempts`, `last_error`, `result`, `msg_hash`, `sent_at`.

- A task is written **in the same database transaction** as the deal status change.
- A partial unique index: **one unfinished task of kind X per deal** - a double tap cannot create two payouts.
- `deal_id` may be empty (test tUSDT faucet in dev).

| Kind | When it is queued |
|---|---|
| `deploy` | "Accept" - create the safe (address computed in advance) |
| `cancel` | cancellation after "Accept" / deposit expired |
| `relay_deposit` | the customer signed the deposit - the courier delivers it ([Deposit](./deposit)) |
| `release` / `refund` | acceptance, auto-acceptance, arbiter decision / refunds |
| `extend_emergency` | move the emergency deadline to the target (`deals.emergency_target`) |
| `confirm_deposit` | the watcher saw a "silent" deposit of the exact amount |
| `return_to_customer` | extra / late money in the cell - to the customer |
| `retry_payout` / `retry_fee` / `retry_refund` | a failed transfer |
| `withdraw_ton` | after closing - collect the remaining TON |
| `gas_topup` | "top up" TON for gas (disabled, `DEPOSIT_TOPUP_ENABLED=0`) |
| `faucet` | dev: test tUSDT |

## Worker (`amber-api/app/worker.py`, the `operator` service)

The only holder of the operator key (`OPERATOR_MNEMONIC` in `.env.operator`). At start it checks that the key matches `OPERATOR_ADDRESS`, otherwise it stops. Wallet transactions are numbered (seqno), so there is one signer working strictly in order.

The cycle for a task:

1. **Read the safe.** If the result is already there (the safe is FUNDED, RELEASED…) - "done" without sending. This is the main protection against double sending after a crash.
2. If the task was sent less than 180 s ago - wait: the message may be in flight (a wallet's external message is valid for 60 s; after 180 it is certainly dead).
3. **Circuit breaker and pause** ([Protections](./protections)), payout review (risk signals, AML) - if needed, the task is held until a human decides.
4. Write `sending`, `attempts + 1`, `sent_at` and **commit before sending**.
5. Send (`amber-api/app/chain/escrow_ops.py`) and wait for the seqno to grow and the safe to reach the expected state.
6. In one transaction: the task `done`, the deal status and log, the next task (`withdraw_ton`, the next `extend_emergency`), `pg_notify`. After commit - bot messages.

After 3 failed attempts - `failed` and an `operation_failed` incident in "Control". Transfers out of the cell (returns, retries) count as done by the **cell balance**: before the first send the worker remembers "how much must remain" (`expect_left`).

Special cases:
- `cancel`, but the safe is already FUNDED (the deposit beat the cancellation) - `Cancel` is not sent, the deal goes to `refunding` + a `refund` task;
- the emergency deadline "target sign": the deal stores the target, the worker takes the freshest value at send time, and after completion, if the target grew, it queues the next task - no extension is lost;
- the target never exceeds the `emergency_cap` (v3); hitting it raises an `emergency_cap_reached` incident.

## Watcher (`amber-api/app/watcher.py`, the `watcher` service)

No key - only get-method reads (free) via toncenter.

- **Deposit.** `accepted` deals with a safe - every 10 s: the safe is FUNDED → under a lock the deal becomes `funded`, the work clock starts, messages go to the parties.
- **"Silent" money.** The balance of the safe's USDT cell: the exact amount without a notification → `confirm_deposit`; the wrong amount → `return_to_customer`; money in a cancelled/refunded safe → `return_to_customer`; money in a paid-out safe → an incident (a human decides: it may be a failed payout or a late transfer).
- **Reconciliation.** Open deals - every minute; recently closed - every 5 minutes; **all safes** - daily and right after start. Database status ≠ safe state → a `status_mismatch` incident. The safe's emergency deadline moved by someone else → a critical `emergency_moved` incident (a sign of a stolen key).
- Any condition must hold for **3 minutes** (money can be "in flight"); the watcher does nothing on a deal with an unfinished task.
- Also: AML checks ([Protections](./protections)), the OFAC list daily, the operator balance and forecast, gas accounting from the operator wallet history (`amber-api/app/gas_ledger.py`).

The watcher's decisions are pure functions (`awaiting_action`, `closed_actions`), covered by tests.

## Reading the blockchain

`amber-api/app/chain/client.py` - a toncenter client with a rate limiter (`TONCENTER_RPS`) and retries on 429. `escrow_reader.read_escrow` strictly checks the length and types of the `get_escrow_data` stack. `check_escrows` - a dev command: reads safes, checks the USDT cell against the minter's answer and recomputes the address from the data.
