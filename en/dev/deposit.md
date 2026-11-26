# Wallets and deposit

## Binding a wallet: ton_proof

A payout and refund address is accepted **only with proof of ownership** (ton_proof) - no manual entry (typos, exchange addresses without a memo).

1. `POST /api/wallet/challenge` → a one-time `payload` (table `wallet_challenges`, 10 minutes).
2. The frontend passes it to TON Connect: `setConnectRequestParameters({ state: 'ready', value: { tonProof } })`.
3. The wallet signs the message `"ton-proof-item-v2/" ++ workchain ++ address hash ++ domain ++ timestamp ++ payload`.
4. `POST /api/wallet/proof` - `amber-api/app/ton_proof.py`: address = hash of `state_init`; the public key from `state_init` by known wallet code (W5R1, V4R2, V3R2; the Telegram wallet - via a get-method); domain - from `FRONTEND_ORIGINS`; time ±10 min; network = `TON_NETWORK`; Ed25519 signature. Only then is the challenge consumed atomically (`DELETE … RETURNING`).

The parties' addresses are written into the safe on "Accept" (`deals.customer_wallet`, `executor_wallet`). Changing the wallet in the Profile affects only new deals.

## Deposit: two paths

The goal is for the customer not to think about gas. The solution is **"our own courier"**.

### Courier (the wallet supports `SignMessage`)

1. `POST /deposit/request` - the server builds a jetton transfer: deal amount → safe, TON change → operator, `forward_ton_amount` 0.05 (without it the safe would not learn about the deposit). The expiry is encoded in `query_id` (`(expiry) << 24 | 24 random bits`): wallets set the signature's `valid_until` to "never".
2. TON Connect `signMessage` - the wallet **signs without sending** and returns an internal message (`internalBoc`).
3. `POST /deposit/signed` - `amber-api/app/deposit.py` parses the signature: exactly one action, from the payer's USDT cell, exactly the deal amount, to this deal's safe, signed by the wallet key; the seqno matches. A `relay_deposit` task is queued.
4. The worker (`escrow_ops.relay_deposit`) sends the signed message to the customer's wallet together with TON for gas (with `init` if the wallet is not deployed yet, always bounceable). The USDT go **directly from the customer's wallet into the safe**.

Before every delivery - checks (`relay_precheck`): the deal awaits the deposit, the wallet seqno = the signature seqno, enough USDT, not expired; otherwise the task is dropped and the customer gets a clear message. Limits on deliveries per deal and per customer per day protect the operator wallet.

Verified: Tonkeeper declares `SignMessage`; Gram Wallet and MyTonWallet do not.

### Self-send (the wallet lacks `SignMessage`)

`POST /deposit/request {mode: "send"}` → a regular `sendTransaction` (0.1 TON attached, change to the customer), then `POST /deposit/sent` - an "in flight" mark. The customer's wallet pays gas (≈ 0.06 TON); with less than 0.11 TON the frontend shows "not enough TON".

::: details Why "top up TON" is disabled
There used to be a fallback: the operator sent the customer 0.11 TON for gas. A hole was found: "accept → tap deposit → get TON → cancel the deal" - with several accounts the limits are bypassed. The code is kept, the switch is `DEPOSIT_TOPUP_ENABLED=0` (SEC-04).
:::

### Paying from another wallet

The safe does not care where the USDT came from (it checks the token and the amount); the customer's wallet in the safe is only the **refund** address. So any of the user's wallets confirmed by ton_proof can pay (`payer` in the deposit requests).

## The "Funded" status

Set only by the watcher, by reading the safe. No frontend or wallet response changes the status.
