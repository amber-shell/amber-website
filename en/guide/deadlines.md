# Deadlines

Deadlines keep a deal from hanging forever: every step has its time, and one side's silence cannot hold the other hostage.

| Step | Deadline | If missed |
|---|---|---|
| Deposit after the executor is confirmed | **12 hours** | The deal is cancelled automatically |
| "Start work" after the deposit | **24 hours** | The customer gets "Take the money back" - refund right away |
| The work | as many days as the deal says, **from the deposit** | The customer can request a refund |
| Answering a refund request | **48 hours** | The money goes back to the customer |
| The customer checks the work | **7 days** after delivery | The work is accepted automatically, the money goes to the executor |
| The arbiter reviews a dispute | **30 days** (the arbiter can extend) | - |

## Reminders

The bot reminds in advance:

- the executor - 3 days and 1 day before the work deadline and when it passes; 6 hours before the end of the time to start;
- the customer - when the work deadline passes and a day before automatic acceptance;
- the executor - 12 hours before the 48 hours to answer run out.

The bot can only write to people who have tapped "Start" in **@ambershell_bot** at least once.

## Extending the work deadline

- **The customer** extends in one tap, with no consent from the executor ("Extend the deadline"): it is always in the executor's favour.
- **The executor** taps "Ask for more time" - how many days and why. The customer approves or declines.
- If the deadline has already passed, the extension counts from now.

## The deadline passed and there is no work

There is no automatic cancellation - the executor might be about to deliver. The customer taps **"Request a refund"**, and the executor has 48 hours to:

- **deliver the work** - the request is lifted, the deal continues;
- **agree to the refund** - the money goes back to the customer;
- **object** - a dispute starts;
- **stay silent** - the money goes back to the customer.

During those 48 hours the customer can change their mind and give the executor more time ("Extend the deadline").
