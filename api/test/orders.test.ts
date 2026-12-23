import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Creator, Product, User } from '../src/generated/client.js';
import { Orders } from '../src/orders/orders.js';
import { Harness, MINUTE, until } from './harness.js';

let t: Harness;
let buyer: User;
let seller: { user: User; creator: Creator };
let product: Product;

beforeAll(async () => void (t = await Harness.start()));
afterAll(() => t.stop());
beforeEach(async () => {
  await t.reset();
  buyer = await t.user();
  seller = await t.creator();
  product = await t.product(seller.creator.id);
});

const checkoutOf = (body: { payUrl: string }) => body.payUrl.split('/').at(-1)!;
const checkoutCalls = () => t.world.calls.filter((call) => call === 'POST /v1/checkout-sessions').length;

describe('placing an order', () => {
  it('twenty identical requests make one order and one checkout', async () => {
    const key = randomUUID();
    const answers = await Promise.all(Array.from({ length: 20 }, () => t.as(buyer).buy(product.id, 'bachs', key)));
    expect(new Set(answers.map(({ status }) => status))).toEqual(new Set([200]));
    expect(new Set(answers.map(({ body }) => body.id)).size).toBe(1);
    expect(await t.db.order.count()).toBe(1);
    expect(checkoutCalls()).toBe(1);
  });

  it('refuses the same key for a different product', async () => {
    const other = await t.product(seller.creator.id, { title: 'Another book' });
    const key = randomUUID();
    await t.as(buyer).buy(product.id, 'bachs', key);
    expect((await t.as(buyer).buy(other.id, 'bachs', key)).body.code).toBe('KEY_REUSED');
  });

  it('keeps its price when the product changes', async () => {
    const { body } = await t.as(buyer).buy(product.id);
    await t.db.product.update({ where: { id: product.id }, data: { priceMinor: 1n } });
    expect((await t.as(buyer).get(`/api/orders/${body.id}`)).body.price).toEqual({ amount: '5000.00', currency: 'NGN' });
  });

  it('refuses drafts, your own product and something you already own', async () => {
    const draft = await t.product(seller.creator.id, { status: 'DRAFT' });
    expect((await t.as(buyer).buy(draft.id)).body.code).toBe('PRODUCT_NOT_FOUND');
    expect((await t.as(seller.user).buy(product.id)).body.code).toBe('OWN_PRODUCT');
    await t.purchase(buyer, product.id);
    expect((await t.as(buyer).buy(product.id)).body.code).toBe('ALREADY_OWNED');
  });

  it('a lost answer from Bachs is retried with the same key and gives one checkout', async () => {
    t.world.dropNextAnswers = 1;
    const key = randomUUID();
    expect((await t.as(buyer).buy(product.id, 'bachs', key)).body.code).toBe('CHECKOUT_UNAVAILABLE');
    const again = await t.as(buyer).buy(product.id, 'bachs', key);
    expect(again.body.payUrl).toContain('/pay/');
    expect(t.world.checkouts.size).toBe(1);
  });

  it("hides other people's orders", async () => {
    const { body } = await t.as(buyer).buy(product.id);
    expect((await t.as(await t.user()).get(`/api/orders/${body.id}`)).status).toBe(404);
    expect((await t.http.get(`/api/orders/${body.id}`)).status).toBe(401);
  });
});

describe('getting paid through Bachs', () => {
  it('the same webhook ten times gives one entitlement and one ledger entry', async () => {
    const { body } = await t.as(buyer).buy(product.id);
    t.world.webhooksBlocked = true;
    const event = await t.world.payCheckout(checkoutOf(body));
    const statuses = await Promise.all(Array.from({ length: 10 }, () => t.world.sendBachs(event!)));
    expect(statuses).toEqual(Array(10).fill(200));
    await t.work();

    const order = await t.order(body.id);
    expect(order.events.map(({ toState }) => toState)).toEqual(['PENDING', 'PAID', 'FULFILLED']);
    expect(await t.db.entitlement.count()).toBe(1);
    expect(await t.db.ledgerTransaction.count({ where: { key: `sale:${body.id}` } })).toBe(1);
    expect(await t.books()).toEqual({
      'provider:bachs NGN': 492_500n, // ₦5,000 minus Bachs's ₦75 fee
      'creator NGN': -450_000n,
      'revenue NGN': -50_000n,
      'provider_fees NGN': 7_500n,
    });
  });

  it('refuses a webhook with one byte changed', async () => {
    const { body } = await t.as(buyer).buy(product.id);
    const signed = t.world.signed({
      id: 'evt_1', type: 'collection.succeeded',
      data: { charge_id: 'ch_1', checkout_id: checkoutOf(body), reference: body.id },
    });
    const send = (raw: string) => t.http.post('/api/webhooks/bachs').set(signed.headers).send(raw);
    expect((await send(signed.body.replace('ch_1', 'ch_2'))).status).toBe(400);
    expect((await t.order(body.id)).state).toBe('PENDING');
    expect((await send(signed.body)).status).toBe(200);
    expect((await t.order(body.id)).state).toBe('PAID');
  });

  it('coming back from the payment page gives nothing by itself', async () => {
    const { body } = await t.as(buyer).buy(product.id);
    expect((await t.as(buyer).get(`/api/orders/${body.id}?checkout_id=${checkoutOf(body)}&status=paid`)).body.state).toBe('PENDING');
    expect((await t.as(buyer).post(`/api/library/${product.id}/download`)).status).toBe(404);
  });

  it('a declined card leaves the order open for another try', async () => {
    const { body } = await t.as(buyer).buy(product.id);
    await t.world.failCheckout(checkoutOf(body));
    expect((await t.order(body.id)).state).toBe('PENDING');
    await t.world.payCheckout(checkoutOf(body));
    expect((await t.order(body.id)).state).toBe('PAID');
  });

  it('a payment that turns up after the order expired still counts', async () => {
    const { body } = await t.as(buyer).buy(product.id);
    await t.world.bachsEvent('checkout.expired', { checkout_id: checkoutOf(body), reference: body.id });
    expect((await t.order(body.id)).state).toBe('EXPIRED');
    await t.world.payCheckout(checkoutOf(body));
    await t.work();
    expect((await t.order(body.id)).state).toBe('FULFILLED');
  });

  it('finds the order when Bachs took the money but we never saved the checkout', async () => {
    t.world.dropNextAnswers = 1;
    await t.as(buyer).buy(product.id);
    const [checkout] = [...t.world.checkouts.values()];
    await t.world.payCheckout(checkout!.id);
    expect(await t.order(checkout!.reference)).toMatchObject({ state: 'PAID', checkoutId: checkout!.id });
  });

  it('keeps an event it cannot match, and still answers 200', async () => {
    const status = await t.world.sendBachs({
      id: 'evt_x', type: 'collection.succeeded',
      data: { charge_id: 'ch_x', checkout_id: 'cs_unknown', reference: 'whatever' },
    });
    expect(status).toBe(200);
    expect((await t.db.providerEvent.findFirstOrThrow()).outcome).toBe('unmatched');
  });

  it("a second order's payment for the same order is flagged for a person", async () => {
    const id = await t.purchase(buyer, product.id);
    await t.db.$transaction((tx) =>
      t.app.get(Orders).paid(tx, id, { provider: 'BACHS', ref: 'ch_second', checkoutId: 'cs_other', cause: 'test' }),
    );
    expect((await t.order(id)).needsHuman).toContain('ch_second');
    expect(await t.db.entitlement.count()).toBe(1);
  });

  it('flags a buyer who paid for the same product in two tabs', async () => {
    const [one, two] = [await t.as(buyer).buy(product.id), await t.as(buyer).buy(product.id)];
    for (const { body } of [one, two]) await t.world.payCheckout(checkoutOf(body));
    await t.work();
    const flags = await t.db.order.findMany({ where: { needsHuman: { contains: 'bought twice' } } });
    expect(flags).toHaveLength(1);
    expect((await t.as(buyer).get('/api/library')).body).toHaveLength(1);
  });

  it('only a provider can mark an order paid', async () => {
    const { body } = await t.as(buyer).buy(product.id);
    await expect(t.db.$transaction((tx) => t.app.get(Orders).move(tx, body.id, 'PAID', 'someone said so'))).rejects.toThrow(
      'cannot go from PENDING to PAID',
    );
  });
});

describe('when things break', () => {
  it('with webhooks blocked, the 10-minute check delivers it, once', async () => {
    const { body } = await t.as(buyer).buy(product.id);
    t.world.webhooksBlocked = true;
    const event = await t.world.payCheckout(checkoutOf(body));
    await t.reconcile();
    expect((await t.order(body.id)).state).toBe('PENDING'); // too soon to ask
    t.travel(11 * MINUTE);
    await t.reconcile();
    await t.work();
    expect((await t.order(body.id)).state).toBe('FULFILLED');
    await t.world.sendBachs(event!); // the webhook finally gets through
    await t.work();
    expect(await t.db.payment.count()).toBe(1);
    expect(await t.db.entitlement.count()).toBe(1);
  });

  it('the check expires what Bachs says expired, and what never got a checkout', async () => {
    const { body } = await t.as(buyer).buy(product.id);
    t.world.webhooksBlocked = true;
    await t.world.expireCheckout(checkoutOf(body));
    const other = await t.product(seller.creator.id);
    t.world.dropNextAnswers = 1;
    await t.as(buyer).buy(other.id);
    t.travel(61 * MINUTE);
    await t.reconcile();
    expect(await t.db.order.count({ where: { state: 'EXPIRED' } })).toBe(2);
  });

  it('with the queue down, work waits and nothing is lost', async () => {
    const { body } = await t.as(buyer).buy(product.id);
    await t.world.payCheckout(checkoutOf(body));
    const { Jobs } = await import('../src/jobs/jobs.js');
    await expect(t.app.get(Jobs).relay(() => Promise.reject(new Error('Redis is down')))).rejects.toThrow('Redis');
    expect(await t.db.outbox.count({ where: { sentAt: null } })).toBe(1);
    await t.work(); // it's back
    expect((await t.order(body.id)).state).toBe('FULFILLED');
  });

  it('the check rescues a paid order whose job disappeared', async () => {
    const { body } = await t.as(buyer).buy(product.id);
    await t.world.payCheckout(checkoutOf(body));
    await t.db.outbox.updateMany({ data: { sentAt: new Date() } });
    t.travel(11 * MINUTE);
    await t.reconcile();
    expect((await t.order(body.id)).state).toBe('FULFILLED');
  });

  it('running the fulfil job again changes nothing', async () => {
    const id = await t.purchase(buyer, product.id);
    await Promise.all([t.app.get(Orders).fulfil(id), t.app.get(Orders).fulfil(id)]);
    expect(await t.db.entitlement.count()).toBe(1);
    await t.books();
  });

  it('a dead email service never takes the product away, and an admin can send it again', async () => {
    t.world.emailDown = true;
    const id = await t.purchase(buyer, product.id);
    expect((await t.order(id)).entitlement?.revokedAt).toBeNull();
    const admin = t.as(await t.user({ role: 'ADMIN' }));
    const { body: failed } = await admin.get('/api/admin/failed-jobs');
    expect(failed).toHaveLength(2); // buyer and creator
    t.world.emailDown = false;
    for (const job of failed) expect((await admin.post(`/api/admin/failed-jobs/${job.id}/retry`)).status).toBe(204);
    expect((await admin.post(`/api/admin/failed-jobs/${failed[0].id}/retry`)).status).toBe(404);
    await t.work();
    expect(t.world.emails.map(({ to }) => to).sort()).toEqual([buyer.email, seller.user.email].sort());
    expect(t.world.emails.some(({ html }) => html.includes('/api/storage'))).toBe(false);
  });

  it('keeps admin routes for admins', async () => {
    expect((await t.as(buyer).get('/api/admin/failed-jobs')).status).toBe(403);
  });
});

describe('refunds', () => {
  it('takes back access and reverses the ledger exactly', async () => {
    const id = await t.purchase(buyer, product.id);
    const admin = t.as(await t.user({ role: 'ADMIN' }));
    expect((await admin.post(`/api/admin/orders/${id}/refund`)).body.state).toBe('FULFILLED'); // Bachs hasn't said yet
    await until(async () => (await t.order(id)).state === 'REFUNDED');
    await t.work();
    expect((await t.as(buyer).post(`/api/library/${product.id}/download`)).status).toBe(404);
    expect(await t.books()).toMatchObject({ 'creator NGN': 0n, 'revenue NGN': 0n, 'provider_fees NGN': 7_500n });
    expect((await admin.post(`/api/admin/orders/${id}/refund`)).body.code).toBe('NOT_REFUNDABLE');
    expect((await t.as(buyer).buy(product.id)).status).toBe(200); // and can be bought again
  });

  it('a refund made in the Bachs dashboard is flagged, not guessed at', async () => {
    const id = await t.purchase(buyer, product.id);
    const { providerRef } = (await t.order(id)).payments[0]!;
    await t.world.bachsEvent('refund.paid', { charge_id: providerRef, reference: 'by-hand', amount: '100.00' });
    expect(await t.order(id)).toMatchObject({ state: 'FULFILLED', needsHuman: expect.stringContaining('outside') });
  });
});
