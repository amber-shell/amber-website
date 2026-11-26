# Smart contract (the deal safe)

Code: `amber-api/blockchain/escrow/contracts/Escrow.tolk` and `escrow-types.tolk`, tests - `tests/escrow.test.tolk`. Language - **Tolk**, tooling - **Acton** (Blueprint, Tact and FunC are outdated).

Principle: the contract knows **only money**. "Started", "delivered", "revision", "dispute" are backend logic; the contract receives only "pay out", "refund", "cancel" and service commands. The simpler the contract, the fewer places for a bug.

## Versions

| Version | Code hash | What's new |
|---|---|---|
| 0.2.0 | `B164E5B7…5E407A` | `Cancel` and the CANCELLED state |
| **0.3.0** (new safes) | `F69C7161…73D25E` | exact fee amount (`fee`), emergency deadline cap (`emergencyCap`), `SetOperator` |

A new version = new code = **different safe addresses**. The backend must understand every version while live deals use it: each version's code lives in `amber-api/app/chain/contracts/escrow-<version>.json`, a safe's version is detected by its code hash (`version_by_code_hash`), and the deal stores `escrow_version`.

## Storage

`state: uint8`, `failedTransfers: uint8` (bits of failed transfers), `dealId: uint128` (the deal UUID as a number - makes the address unique), `emergencyCap: uint32` (v3; in v2 this slot is `feeBps: uint16`), `emergencyAt: uint32`, `amount: coins` (the deposit), `fee: coins` (v3), `termsHash: uint256`, `jettonWallet: address?`, refs to cells `parties {customer, executor, feeWallet}` and `authorities {operatorAddress, arbiter, jettonMinter}` (6 addresses do not fit in one cell).

A safe address = hash(code + initial data), so the backend computes it **before** deployment. The Python packing (`amber-api/app/chain/escrow_contract.py`) matches Acton bit for bit on reference sets (`scripts/golden-address.tolk` ↔ `tests/test_escrow_address.py`).

## States

`0 INITIALIZING` → `1 AWAITING_DEPOSIT` → `2 FUNDED` → `3 RELEASED` / `4 REFUNDED`; from 0/1 via `Cancel` → `5 CANCELLED`.

## Messages (opcode `0x4553000N`)

| Message | From | When | What it does |
|---|---|---|---|
| `InitEscrow` `…01` (with deployment) | operator | INITIALIZING | asks the minter for its own jetton wallet address (TEP-89); checks parameters and the battery charge |
| `ResponseWalletAddress` (TEP-89) | the minter only | INITIALIZING | stores `jettonWallet` → AWAITING |
| `TransferNotificationForRecipient` | its own `jettonWallet` only | AWAITING and amount = `amount` | → FUNDED; otherwise (wrong amount, extra deposit, CANCELLED) - return to sender |
| `Release` `…02` | operator / arbiter | FUNDED | `amount − fee` to the executor, `fee` to the fee wallet → RELEASED |
| `Refund` `…03` | operator / arbiter | FUNDED | the whole `amount` to the customer → REFUNDED |
| `ConfirmDeposit` `…04` | operator | AWAITING | → FUNDED (a "silent" deposit without notification; the backend checked the cell balance) |
| `ReturnToCustomer` `…05` | operator | not FUNDED | the given amount - **to the customer only** (stuck money) |
| `RetryTransfer` `…06` | operator | RELEASED / REFUNDED | retry a failed transfer; the contract picks recipient and amount |
| `ExtendEmergency` `…07` | operator / arbiter | ≤ FUNDED | move the emergency deadline only forward and not past `emergencyCap` |
| `EmergencyRefund` `…08` - **external** | anyone | AWAITING, FUNDED, CANCELLED; `now ≥ emergencyAt` | `amount` to the customer, gas from the battery |
| `WithdrawTon` `…09` | operator | closed | the remaining TON to the operator (in CANCELLED the emergency charge stays) |
| `Cancel` `…0A` | operator / arbiter | INITIALIZING / AWAITING | → CANCELLED |
| `SetOperator` `…0B` | **arbiter only** | always | change the operator (money recipients do not change) |

Get-methods: `get_escrow_data` (16 values, field order kept across versions), `state`, `terms_hash`, `emergency_at`.

## Errors

`401` NotOperator, `402` NotOperatorOrArbiter, `403` NotJettonMinter, `404` NotJettonWallet (fake token), `405` NotArbiter, `409` WrongState, `422` InvalidParams, `423` NotEnoughGas, `425` TooEarly, `0xFFFF` InvalidMessage.

## Safe jetton handling

- a deposit notification is accepted only from **its own** jetton wallet, whose address came from the stored minter (TEP-89) - a fake token with the same name is rejected;
- the amount is checked in minimal units; a wrong one is returned to the sender;
- the notification may not arrive (the sender set `forward_ton_amount = 0`) - the fallback is `ConfirmDeposit` after the backend checks the cell balance;
- a failed transfer: an error in our own cell - a bounce and a flag in `failedTransfers`; an error further down the chain - the money silently returns to the cell, the backend sees it by balance and sends `RetryTransfer`. No double payout: transfers only come from the cell.

## Gas

`TRANSFER_VALUE` 0.1 TON per jetton transfer, `GAS_RESERVE` 0.02, `EMERGENCY_RESERVE` 0.15 (the emergency exit battery), deployment with 0.3 TON. The fee is capped at 10% of the deposit (`MAX_FEE_DIVISOR`). Unspent gas returns to the command's sender.

## Tests

- 85 emulator tests in Acton covering every outcome: wrong amount, fake jetton, repeats, wrong sender, timeouts, deposit without notification, cancellation and late deposit, emergency exit, deadline cap, operator change;
- mutation testing 92%: surviving mutants analysed and harmless;
- live runs on testnet: payout, refund, cancellation with a late deposit, emergency refund through the "Lifeline" page.

::: warning Before mainnet
Check TEP-89 on the real USDT minter and its transfer gas (SEC-07), an independent audit (SEC-06), a multisig arbiter (SEC-05). Contract changes - only by the owner's separate decision.
:::
