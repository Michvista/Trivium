import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Creator, Product, User } from '../src/generated/client.js';
import { Harness } from './harness.js';

let t: Harness;
let buyer: User;
let seller: { user: User; creator: Creator };
let product: Product;
const BUYER = 900001;

beforeAll(async () => void (t = await Harness.start()));
afterAll(() => t.stop());
beforeEach(async () => {
  await t.reset();
  buyer = await t.telegramUser(BUYER);
  seller = await t.creator();
  product = await t.product(seller.creator.id);
});
const invoice = async () => (await t.as(buyer).buy(product.id, 'stars')).body;

describe('mini app login', () => {
  const login = (initData: string) => t.http.post('/api/auth/telegram').send({ initData });

  it('trusts data Telegram signed, and makes one account per person', async () => {
    const initData = t.world.initData({ id: 55, first_name: 'Chidi' });
    const first = await login(initData);
    const second = await login(initData);
    expect(first.status).toBe(200);
    expect(second.body.user.id).toBe(first.body.user.id);
  });

  it('refuses edited, old and unsigned data', async () => {
    const good = t.world.initData({ id: 55, first_name: 'Chidi' });
    expect((await login(good.replace('55', '56'))).status).toBe(401);
    expect((await login(t.world.initData({ id: 55, first_name: 'C' }, new Date(Date.now() - 2 * 3_600_000)))).status).toBe(401);
    expect((await login('user=%7B%22id%22%3A55%7D')).status).toBe(401);
  });
});

describe('Stars', () => {
  it('buys with a Stars invoice and never a Bachs link', async () => {
    const order = await invoice();
    expect(order.price).toEqual({ amount: '250', currency: 'XTR' });
    expect(t.world.calls).toEqual([]);
    const paid = await t.world.payInvoice(order.payUrl, BUYER);
    expect(paid.status).toBe('paid');
    for (let i = 0; i < 10; i++) await t.world.telegramUpdate(paid.update!);
    await t.work();
    expect((await t.order(order.id)).state).toBe('FULFILLED');
    expect(await t.db.payment.count()).toBe(1);
    expect(await t.books()).toEqual({ 'provider:stars XTR': 250n, 'creator XTR': -225n, 'revenue XTR': -25n });
    expect(t.world.messages[0]).toMatchObject({ chatId: BUYER, text: expect.stringContaining('250 Stars') });
  });

  it('says no at the last moment to the wrong person, a paid order and a withdrawn product', async () => {
    const order = await invoice();
    expect(await t.world.payInvoice(order.payUrl, 1)).toMatchObject({ status: 'failed', error: expect.stringContaining('someone else') });
    await t.db.product.update({ where: { id: product.id }, data: { status: 'ARCHIVED' } });
    expect((await t.world.payInvoice(order.payUrl, BUYER)).error).toContain('no longer for sale');
    await t.db.product.update({ where: { id: product.id }, data: { status: 'PUBLISHED' } });
    expect((await t.world.payInvoice(order.payUrl, BUYER)).status).toBe('paid');
    expect((await t.world.payInvoice(order.payUrl, BUYER)).error).toContain('already finished');
  });

  it('refuses updates without our secret', async () => {
    expect(await t.world.telegramUpdate({ message: { text: '/start', from: { id: 1 } } }, 'wrong')).toBe(401);
  });

  it('cannot be used from the web', async () => {
    expect((await t.as(await t.user()).buy(product.id, 'stars')).body.code).toBe('NEEDS_TELEGRAM');
  });

  it('refunds Stars straight away', async () => {
    const order = await invoice();
    await t.world.payInvoice(order.payUrl, BUYER);
    await t.work();
    const admin = t.as(await t.user({ role: 'ADMIN' }));
    expect((await admin.post(`/api/admin/orders/${order.id}/refund`)).body.state).toBe('REFUNDED');
    expect((await t.books())['creator XTR']).toBe(0n);
  });

  it('stops messaging somebody who blocked the bot', async () => {
    t.world.blockedBot.add(BUYER);
    const order = await invoice();
    await t.world.payInvoice(order.payUrl, BUYER);
    await t.work();
    expect((await t.order(order.id)).state).toBe('FULFILLED');
    expect(await t.db.failedJob.count()).toBe(0);
  });

  it('answers /start, /paysupport and /terms', async () => {
    for (const text of ['/start', '/paysupport', '/terms', 'hello']) {
      expect(await t.world.telegramUpdate({ message: { text, from: { id: BUYER, first_name: 'A' } } })).toBe(200);
    }
    expect(t.world.messages).toHaveLength(3);
  });
});

describe('linking a web account', () => {
  it('moves Telegram purchases across, and the code works once', async () => {
    const order = await invoice();
    await t.world.payInvoice(order.payUrl, BUYER);
    await t.work();
    const web = await t.user();
    const { body } = await t.as(web).post('/api/auth/link-code');
    expect((await t.as(buyer).post('/api/auth/link', { code: '00000000' })).body.code).toBe('WRONG_CODE');
    const linked = await t.as(buyer).post('/api/auth/link', { code: body.code });
    expect(linked.body.user).toMatchObject({ id: web.id, telegramLinked: true });
    expect((await t.as(web).get('/api/library')).body).toHaveLength(1);
    const other = await t.telegramUser(77);
    expect((await t.as(other).post('/api/auth/link', { code: body.code })).body.code).toBe('WRONG_CODE');
  });
});
