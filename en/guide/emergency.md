# If AmberShell disappears

Imagine the worst: the AmberShell server is destroyed, the bot is blocked, the site does not open. The money in deals **will not be lost**. It is not held by AmberShell but in each deal's safe - a smart contract on the blockchain - and every safe has an **emergency exit**.

## How it works

Picture a safe-deposit box with a built-in timer. Until the timer goes off, only the bank opens the box, by the rules. Once the timer goes off, anyone can open it - **but the money drops out only to the customer**.

- The **emergency deadline** is that timer. It is written into the safe when it is created: the work deadline + a 30-day margin.
- When a deadline is extended, work is returned for revision or a dispute opens, AmberShell moves the timer forward itself. In an honest deal it never goes off - the customer cannot "emergency-withdraw" in the middle of normal work.
- If AmberShell has stopped working, nobody moves the timer. When it goes off, **anyone** can press "Return the money to the customer" - the customer, a friend, even the executor. The result is the same: the whole deposit goes to the customer's wallet recorded in the safe.

## What to do

1. **Find the deal safe address.** It is in the deal card: the "Terms" tab → "Emergency exit". Save it in advance - for example, copy it to Telegram "Saved Messages".
2. **Open the emergency refund page: [emergency.ambershell.org](https://emergency.ambershell.org/).** It works separately from AmberShell: on a different host, reading the blockchain directly. A link with the safe address already filled in is in the same "Emergency exit" section. You can save the page as a file (the browser's "Save as") and open it from your computer even if the site stops loading; an internet connection is still needed to reach the blockchain.
3. **Paste the safe address.** The page shows the deal state, the amount, how much USDT is in the safe, the refund wallet and the emergency deadline with a countdown.
4. **Wait for the emergency deadline.** Nobody can refund earlier - this protects the executor.
5. **Press "Return the money to the customer".** A minute later the money arrives at the customer's wallet. Pressing again changes nothing.

No wallet is needed for this: the safe pays the network fee itself from a reserve placed in it in advance.

## Good to know

::: warning A deliberate trade-off
The emergency exit always returns the money **to the customer** - even if the executor has delivered the work but the customer has not accepted it. The safe cannot check work or split money; if AmberShell is gone, the sides settle it between themselves.
:::

- The emergency exit does not touch **closed deals** (already paid out or refunded).
- If no money was ever deposited, there is nothing to return.
- If the safe has run out of its fee reserve, the page will suggest sending 0.2 TON to the safe address - after that the button works.
- The money goes to the wallet recorded in the safe. If access to it is lost (secret words lost), nobody can return it.
- The emergency deadline cannot be moved forever: no later than one year after the original deadline, the emergency exit opens in any case.
