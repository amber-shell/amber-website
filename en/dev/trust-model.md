# Trust model

The chosen model is the **"operator with limited rights"** (model B in the decision history).

## Roles and keys

| Key | What it can do in a safe | Where it lives |
|---|---|---|
| **Operator** (the platform's hot key) | create a safe, `Release`, `Refund`, `Cancel`, `ConfirmDeposit`, `ReturnToCustomer`, `RetryTransfer`, `ExtendEmergency`, `WithdrawTon` | only in the worker; in production - a secret store, with a small TON balance on the wallet |
| **Arbiter** (cold key; a multisig for mainnet) | `Release`, `Refund`, `Cancel`, `ExtendEmergency`, **`SetOperator`** | off the server |
| **Anyone** | the external `EmergencyRefund` after the emergency deadline | - |

An "arbiter" in the Mini App is a person's role in our system. Arbiters' decisions are executed by the **operator key** through the same queue; the arbiter address in the safe is a backup key (changing the operator, emergencies).

## The core guarantee

The contract can send USDT **only** to three addresses written at creation and never changed:

- the executor - `amount − fee`;
- the fee wallet - `fee`;
- the customer - the whole `amount`.

The contract has no command with an arbitrary recipient.

## What a thief can do

| What is stolen | Can | Cannot | Protection |
|---|---|---|---|
| operator key | pay out to the executor or refund the customer early; cancel unpaid deals; move the emergency deadline | send money to themselves | the arbiter changes the operator (`SetOperator`); emergency deadline cap; a new operator wallet |
| server / database access | queue a "pay out" task on someone else's deal, make themselves a party | bypass the contract | payout circuit breaker and pause, human payout review, AML, heartbeats |
| arbiter key | the same as the operator + change the operator | send money to themselves | a multisig for mainnet |

The attack "break into the server → become the executor in many funded deals → pay yourself early" is what the [protections](./protections) are for: amount limits, the payout circuit breaker, the pause, manual review of suspicious payouts.

## The emergency exit

Whatever happens to the platform, the customer gets the money:

- the safe stores an **emergency deadline** `emergencyAt`; after it, **anyone** can send an external `EmergencyRefund` message - no wallet, no signature; the money goes only to the customer;
- the gas for it comes from a "battery" (`EMERGENCY_RESERVE` = 0.15 TON) put into the safe at creation;
- the backend keeps an invariant: `emergencyAt` ≥ the latest active deal deadline + 30 days - otherwise the customer could "emergency-withdraw" in the middle of a legitimately long deal;
- since contract 0.3.0 the deadline cannot be moved past a **cap** (`emergencyCap` = original deadline + 365 days) - a stolen key cannot disable the emergency exit forever;
- the emergency refund page (`amber-emergency/index.html`) lives outside our infrastructure.

**A deliberate trade-off:** if the platform dies after the executor delivered the work, the emergency exit still returns the money to the customer.

## Honest terms

Users trust the platform with the operator and arbiter roles. We do not promise "nobody can touch the money" - we promise "the money can only go to the executor, back to the customer, or as the fee".
