# What is AmberShell

AmberShell is a Telegram mini app for safe deals between a customer and an executor. Payments are in **USDT** (a digital dollar) on the TON network.

## Why you need it

You found an executor in a Telegram channel and agreed on a price - and now someone has to take the risk first. If the customer pays upfront, the executor may vanish. If the executor works first, the customer may not pay.

AmberShell removes that risk. Think of a bank safe-deposit box with release rules:

1. The customer puts the money into the box - the **deal safe**.
2. The executor sees the money is there and works with peace of mind.
3. The customer accepts the work - the safe releases the money to the executor.

Until the work is accepted, the money goes neither to the executor nor back to the customer just because they want it. If the sides cannot agree, an arbiter decides.

## A guarantor, not a marketplace

AmberShell has no catalogue of executors, no search and no chat. Find each other and discuss the task anywhere - Telegram, social networks, forums. People come to AmberShell for one thing: a **guarantee** that nobody gets cheated.

## The main rules

::: tip The deal card is the contract
What to do, acceptance criteria, amount and deadline are written in the deal and never change after it is created. The arbiter cannot see your chats outside AmberShell: **what is not in the deal did not happen**.
:::

::: warning Work only after "Funded"
The executor starts working only when the deal status in AmberShell is **"Funded"**. Payment screenshots, receipts and "I already paid" mean nothing.
:::

- Work counts as delivered only when the executor taps **"Submit work"** in the app.
- An extra payment or extra work is a **new deal**: the amount is written into the smart contract and never changes.
- The only official bot is **@ambershell_bot**.

## Where the money can go

Each deal's smart contract can physically send money only:

- **to the executor** - when the work is accepted or the arbiter rules in their favour;
- **back to the customer** - on a refund (always the whole deposit, fee included);
- **the 1% fee** - to the AmberShell wallet, only on a successful deal.

Nowhere else - not to AmberShell, not to anyone. This is written in the contract code, and it cannot be changed after the deal is created.

::: info Honestly about trust
AmberShell sends commands to the safe (pay out or refund) and acts as the arbiter in disputes. You trust us with these roles. But we cannot take the money for ourselves: the contract has no such command.
:::

## Where to start

- [Quick start](./quick-start) - what you need for your first deal.
- **Practice deal** - walk through a whole deal in 2 minutes with no money: Profile → "About" → "Practice deal".
