# Money and fees

## The currency

All deals are in **USDT** on the TON network. USDT is a "digital dollar": its price is tied to the US dollar, so the deal amount does not jump around like crypto prices.

## The 1% fee - on top

The AmberShell fee is **1%**, added **on top** of the executor's amount:

| | Example |
|---|---|
| The executor gets | **100 USDT** - exactly the amount in the deal |
| AmberShell fee | 1 USDT |
| The customer deposits | **101 USDT** |

The executor's amount is a whole number of USDT, so the fee is always exact, with no rounding.

::: tip A fee only for successful deals
Any refund to the customer is **the whole deposit, fee included**. AmberShell earns only when the work is accepted.
:::

## Who pays network fees

Every blockchain transfer costs a small network fee (paid in TON):

- **Creating the deal safe, payout and refund** - paid by AmberShell.
- **The deposit** - depends on the wallet. Wallets that can "sign without sending" (for example, Tonkeeper) make the deposit with no fee for you: AmberShell delivers the transfer and pays for it. With other wallets you pay a network fee of ≈ 0.06 TON. More - [Wallet and deposit](./wallet).

## Where the money is

The deposit sits in the **deal safe** - a separate smart contract created for each deal. Not with AmberShell and not with the executor.

The safe can send the money only:

- to the executor (the executor's amount), plus the fee to the AmberShell wallet;
- or back to the customer - the whole deposit.

The executor's and customer's addresses are written into the safe when the customer confirms the executor, and they never change afterwards. That is why changing your wallet in the Profile affects only new deals.

## Amount limits

During the pilot the deal amount has a lower and an upper limit - they are shown right in the deal form. The number of open deals per person is also limited.

## Extra payment and extra work

The amount is written into the safe and does not change. Need an extra payment or extra work - create a **new deal**.
