# Wallet and deposit

## Why a wallet

- **Customer** - to make the deposit. Refunds come back to the same wallet.
- **Executor** - to receive the payout. You do not need TON or USDT on it.

AmberShell does not hold your money and has no access to your wallet. The wallet stays yours.

## How to connect

Profile → "Connect wallet" → choose your wallet app (for example, Tonkeeper) → confirm.

When connecting, the wallet signs a short confirmation "this wallet is mine". It is **not a transfer and not a permission to take money** - this is how AmberShell makes sure the payout address really belongs to you and was not typed with a mistake.

::: danger Secret words
AmberShell **never** asks for your wallet's secret words (seed phrase) - not on the site, not in the bot, not in private messages. Whoever asks for them is a scammer.
:::

## Changing the wallet

You can change the wallet in the Profile at any time. But in deals that are already accepted, the addresses are written into the safe and do not change: the new wallet is used only in new deals.

## How the deposit works

Tap "Deposit N USDT" on the deal page. Your wallet opens - confirm. The money goes **from your wallet straight into the deal safe**.

There are two ways - AmberShell picks automatically, depending on the wallet:

| | The wallet can "sign without sending" | A regular wallet |
|---|---|---|
| What you do | Sign the transfer | Confirm the transfer |
| Who delivers it | AmberShell | The network |
| Network fee | **paid by AmberShell** | ≈ 0.06 TON from your wallet |
| Example | Tonkeeper | Many other wallets |

With a regular wallet you need about **0.11 TON** on it: 0.1 TON is attached to the transfer, and whatever is not spent on the fee comes back to you.

::: tip Want it fee-free
Connect a wallet that can make the deposit with no fee (verified: Tonkeeper). The list of verified wallets will grow.
:::

## Paying from another wallet

You can make the deposit from another wallet of yours - as long as it is confirmed in AmberShell (connected via TON Connect). The deposit sheet has a "Pay from another wallet" button.

A refund will still come back to the wallet recorded in the deal (the one connected when you confirmed the executor). Before you confirm the executor, AmberShell shows how much USDT and TON that wallet holds - if something is short, change the wallet before confirming.

## If something went wrong

- **You sent the wrong amount** - the safe returns the money automatically. Deposit exactly the amount in the deal.
- **You sent it after the deal was cancelled** - the money comes back by itself.
- **The transfer seems stuck** - "Funded" appears by itself, usually within a minute, once AmberShell sees the money in the safe. Do not send again right away - wait a few minutes.

Only AmberShell sets "Funded", after reading the safe on the blockchain. "I sent it" or a screenshot does not replace it.
