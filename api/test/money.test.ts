import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Creator, Product, User } from '../src/generated/client.js';
import { Money, splitSale } from '../src/money/money.js';
import { DAY, Harness, MINUTE, until } from './harness.js';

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

describe('money', () => {
  it('splits 333 kobo into 33 and 300', () => {
    const { fee, creator } = splitSale(Money.of(333n, 'NGN'));
    expect([fee.minor, creator.minor]).toEqual([33n, 300n]);
  });

  it.each(['-1', '1,000', '1.234', '1e3', '', ' 5'])('refuses "%s"', (text) => {
    expect(() => Money.parse(text, 'NGN')).toThrow();
  });

  it('has no half Stars and never mixes currencies', () => {
    expect(() => Money.parse('1.5', 'XTR')).toThrow();
    expect(() => Money.of(1n, 'NGN').plus(Money.of(1n, 'XTR'))).toThrow('Cannot mix');
  });
});

describe('the ledger in Postgres', () => {
  it('refuses a transaction that does not balance', async () => {
    await expect(
      t.db.ledgerTransaction.create({
        data: { key: 'bad', entries: { create: [{ account: 'revenue', currency: 'NGN', amountMinor: 1n, availableAt: new Date() }] } },
      }),
    ).rejects.toThrow();
  });

  it('refuses to change or delete an entry', async () => {
    await t.purchase(buyer, product.id);
    await expect(t.db.ledgerEntry.updateMany({ data: { amountMinor: 0n } })).rejects.toThrow();
    await expect(t.db.ledgerEntry.deleteMany()).rejects.toThrow();
  });
});

describe('paying creators', () => {
  const account = { bankCode: '058', accountNumber: '0001112223' };
  const ready = async () => {
    await t.as(seller.user).put('/api/creators/me/payout-account', account);
    await t.purchase(buyer, product.id);
    t.travel(7 * DAY + MINUTE);
  };
  const only = () => t.db.payout.findFirstOrThrow();
  const sent = () => t.world.calls.filter((call) => call === 'POST /v1/payouts').length;

  it('stores the last four digits and nothing more', async () => {
    const { body } = await t.as(seller.user).put('/api/creators/me/payout-account', account);
    expect(body.payoutAccount).toBe('GTBank, ending 2223');
  });

  it('waits 7 days, then pays once however often it runs', async () => {
    await ready();
    t.travel(6 * DAY);
    await t.payouts();
    expect(await t.db.payout.count()).toBe(0);
    t.travel(7 * DAY + MINUTE);
    await Promise.all([t.payouts(), t.payouts(), t.payouts()]);
    await until(async () => (await only()).state === 'PAID');
    expect(sent()).toBe(1);
    expect((await only()).amountMinor).toBe(450_000n);
    expect(await t.books()).toMatchObject({ 'creator NGN': 0n, 'paying_out NGN': 0n, 'provider:bachs NGN': 42_500n });
  });

  it('puts the money back when a payout fails or is refused', async () => {
    await ready();
    t.world.payoutOutcome = 'failed';
    await t.payouts();
    await until(async () => (await only()).state === 'FAILED');
    expect((await t.books())['creator NGN']).toBe(-450_000n);
    t.world.payoutOutcome = 'refused';
    t.travel(8 * DAY + MINUTE);
    await t.payouts();
    expect(await t.db.payout.count({ where: { state: 'FAILED' } })).toBe(2);
    expect((await t.books())['creator NGN']).toBe(-450_000n);
  });

  it('checks a payout with no answer instead of sending it again', async () => {
    await ready();
    t.world.webhooksBlocked = true;
    t.world.dropNextAnswers = 1;
    await t.payouts();
    expect((await only()).state).toBe('UNKNOWN');
    await until(async () => [...t.world.payouts.values()][0]?.status === 'completed');
    t.travel(7 * DAY + 10 * MINUTE);
    await t.reconcile();
    expect((await only()).state).toBe('PAID');
    expect(sent()).toBe(1);
  });

  it('leaves small balances for later', async () => {
    product = await t.product(seller.creator.id, { priceMinor: 100_000n });
    await ready();
    await t.payouts();
    expect(await t.db.payout.count()).toBe(0);
  });

  it('shows a dashboard that agrees with the ledger', async () => {
    await t.purchase(buyer, product.id);
    const { body } = await t.as(seller.user).get('/api/creators/me/dashboard');
    expect(body.balances[0]).toEqual({
      currency: 'NGN', payable: { amount: '0.00', currency: 'NGN' }, onHold: { amount: '4500.00', currency: 'NGN' },
    });
    expect(body.days).toHaveLength(30);
    expect(body.days.at(-1).naira.amount).toBe('4500.00');
    expect(body.topProducts[0]).toMatchObject({ sales: 1, naira: { amount: '4500.00' } });
    expect(body.sales[0]).toMatchObject({ buyer: 'Ada', earned: { amount: '4500.00' } });
    expect(JSON.stringify(body)).not.toContain(buyer.email);
  });
});
