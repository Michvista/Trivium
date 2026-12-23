# Trivium

A shop for digital things made by African creators: ebooks, templates, courses and recipe packs. Buyers pay in naira through Bachs on the web, or in Stars inside Telegram. Creators get 90%, paid to their bank account.

Both ways to pay end in the same place, and paying once always means getting it once.

| Folder | Stack | Owns |
| --- | --- | --- |
| `api/` | NestJS, Prisma, PostgreSQL, BullMQ | Catalogue (GraphQL), orders, files, ledger, payouts. A second process, the worker, does the slow work |
| `web/` | SvelteKit, rendered on the server | Marketplace, recipes, checkout, library, creator dashboard |
| `mini/` | React, served by the API at `/app` | The Telegram mini app |

## Run it

You need Node 22.12 or newer, PostgreSQL and Redis. `docker compose up -d` starts the last two.

```sh
cd mini && npm install && npm run build:local
cd ../api && npm install && cp .env.example .env
npm run build
DATABASE_URL=postgresql://dev:dev@localhost:5432/trivium npm run migrate
npm run seed                  # 200 products, a month of sales, prints a password
cd ../web && npm install && cp .env.example .env
```

Then one terminal each:

```sh
cd api && npm run fakes       # http://localhost:4010
cd api && npm run dev         # http://localhost:4000
cd api && npm run dev:worker
cd web && npm run dev         # http://localhost:3000
```

The mini app is at `http://localhost:4000/app/`.

You don't need any accounts for this. The fakes on port 4010 stand in for Bachs, Telegram and Resend over real HTTP, with real signatures. Open that page to read the emails that were "sent" and to block webhooks.

### Use the real sandboxes

**Bachs.** Set `BACHS_API_KEY` and `BACHS_WEBHOOK_SECRET`, and delete `BACHS_BASE_URL`. Point a webhook at `https://<api>/api/webhooks/bachs` for `collection.succeeded`, `checkout.expired`, `refund.paid`, `refund.failed`, `payout.paid` and `payout.failed`. The sandbox refuses localhost redirects, so `WEB_URL` has to be public.

**Telegram.** Make a bot in Telegram's test environment, set its token and `TELEGRAM_TEST_ENV=true`, and delete `TELEGRAM_API_URL`. Run `node --env-file=.env dist/cli/set-telegram-webhook.js` once. In BotFather, set the menu button to `https://<api>/app/`.

**Files.** Set the `S3_` values to keep files in a bucket. Keep it private, and allow `PUT` from `WEB_URL` in its CORS settings, because uploads go there straight from the browser.

## An order

```mermaid
stateDiagram-v2
  [*] --> PENDING: order placed
  PENDING --> PAID: Bachs or Telegram confirms
  PENDING --> EXPIRED: nobody paid
  EXPIRED --> PAID: a late payment still counts
  PAID --> FULFILLED: access granted
  PAID --> REFUNDED
  FULFILLED --> REFUNDED
```

Only a signed webhook, or an answer we asked the provider for, can move an order to `PAID` or `REFUNDED`. The page people come back to can't.

```mermaid
sequenceDiagram
  participant P as Bachs or Telegram
  participant A as API
  participant D as PostgreSQL
  participant W as Worker
  P->>A: signed webhook
  A->>D: save event, mark PAID, write outbox (one transaction)
  A-->>P: 200
  W->>D: read outbox, put it on the queue
  W->>D: access, ledger, FULFILLED (one transaction)
  W->>W: email and Telegram message
```

## What happens when

**The same webhook arrives ten times.** The event ID is a primary key. The first one counts and the other nine answer 200 and change nothing.

**The webhook never arrives.** Every 10 minutes the worker asks Bachs about orders that have been waiting for more than 10. If one was paid, it goes down the same path as a webhook.

**You click Buy twice.** Both clicks carry the same `Idempotency-Key`, and a unique constraint allows one order. Both get the same payment page.

**Someone goes straight to the success page.** They see "Checking your payment", because that's all the page knows. It asks the server, and the server hasn't been paid.

**Bachs times out while we're creating the checkout.** The order stays `PENDING`. Trying again uses the same key at Bachs, so there's still one checkout. If they somehow pay anyway, we match it by the order ID.

**Redis goes down.** Orders and payments don't use it. Work waits in the outbox table and moves when Redis is back. If Redis loses everything, the 10-minute check finds paid orders with nothing delivered.

**The email service goes down.** Access was already given. The email is tried three times, then kept in `failed_jobs`, where an admin can send it again.

**Someone pays twice for one order.** The second payment is saved and the order is flagged. A person decides, because giving money back isn't something to guess at.

**Someone buys the same thing in two tabs.** Both orders count, they own it once, and the second order is flagged for a refund.

**A creator takes a product down.** It leaves the shop. Everyone who bought it still has it.

**A payout gets no answer.** The money stays set aside and we look the payout up by our own reference. We never send it again.

## Admin

There's no admin page yet. These need a login with the `ADMIN` role:

| Request | What it does |
| --- | --- |
| `GET /api/admin/orders/attention` | Orders a person has to look at |
| `POST /api/admin/orders/:id/settled` | Clear that flag |
| `POST /api/admin/orders/:id/refund` | Give the money back |
| `GET /api/admin/failed-jobs` | Jobs that used up their retries |
| `POST /api/admin/failed-jobs/:id/retry` | Send one again |

## Tests

```sh
cd api && npm test
```

They need a migrated database at `TEST_DATABASE_URL` and a role that may create databases, because each file runs in its own copy. They run the real app against the fakes and cover everything under "What happens when".
