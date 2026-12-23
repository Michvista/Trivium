# Decisions

**GraphQL for browsing, REST for everything that changes something.** Pages need different slices of the catalogue, which is what GraphQL is good at. Orders, files and logins need status codes, idempotency headers and rate limits, which REST has already.

**PostgreSQL decides, the queue only carries.** Marking an order paid and writing down the work it causes happen in one transaction. Adding a job straight to Redis would leave a gap where the order is paid and nobody delivers it.

**One path for both payment methods.** Bachs and Telegram differ in how they prove a payment. After that it's the same function, so a fix for one is a fix for both.

**`collection.succeeded` pays, `checkout.completed` doesn't.** Bachs sends both. Acting on one means there's one place to get it right. `collection.failed` changes nothing, because the buyer can still try another card.

**An expired order can still become paid.** Bank transfers arrive late. Keeping someone's money without giving them the product would be worse than an odd-looking state change.

**Prices are naira only in version 1.** The build doc allows more currencies. One is enough to prove the design, and the ledger already keeps each currency separate. Stars have their own price, set by the creator, because there's no fair automatic rate.

**Trivium pays Bachs's fee.** The creator's 90% is of the full price, so they can work out their share in their head.

**Our 10% rounds down.** On ₦3.33 we take 33 kobo and the creator gets 300. No kobo goes missing.

**Payouts wait 7 days, and only cover naira.** The wait leaves time for refunds. Stars can only be withdrawn by the bot's owner, through Telegram, so those are paid by hand.

**Real payouts to creators need a different Bachs setup.** Bachs says payouts may only go to accounts that belong to the account holder. That's fine in the sandbox. Before going live, ask Bachs how marketplaces should do it.

**A refund made in the Bachs dashboard only raises a flag.** It could be for part of the price. Refunds made through Trivium carry our own reference, so those are handled automatically.

**No Bachs link in the mini app.** Telegram requires Stars for digital goods. The mini app doesn't even ask the API for the naira price.

**Files are never public.** Downloads check ownership every time and give a link that works for 5 minutes. Emails link to the library, not to the file.

**The page size is part of what a query costs.** Every field costs 1, multiplied by the size of the list it's in, up to 1,500. Limiting depth alone doesn't stop someone asking for the same list 60 times.

**Rate limits are counted in memory, per visitor.** Visitors reach the API through the web server, so it trusts two `X-Forwarded-For` hops. Someone who calls the API directly could fake that header and get around the login limit. Before going live, put the API on a private network or count per account.

**The fakes are a server, not mocks.** The app uses the real Bachs SDK against them and only the address changes. The risk is a fake that's wrong in the same way we are, so a run against the real sandbox still matters.
