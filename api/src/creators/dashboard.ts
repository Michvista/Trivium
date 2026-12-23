import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { Database } from '../common/database.js';
import { Ledger } from '../ledger/ledger.js';
import { Money, splitSale } from '../money/money.js';

const DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;
/** Lagos has no summer time, so days are always 24 hours. */
const lagosDay = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(date);

/** Every amount comes from the ledger, so it always agrees with what gets paid out. */
@Injectable()
export class Dashboard {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly ledger: Ledger,
  ) {}

  async for(creatorId: string) {
    const now = this.clock.now();
    const account = `creator:${creatorId}`;
    const since = new Date(now.getTime() - (DAYS - 1) * DAY_MS);
    const [naira, stars, perDay, top, sales, payouts] = await Promise.all([
      this.ledger.creatorBalance(creatorId, 'NGN'),
      this.ledger.creatorBalance(creatorId, 'XTR'),
      this.db.$queryRaw<{ day: string; currency: string; minor: bigint }[]>`
        SELECT to_char(e.created_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS day, e.currency,
               (-sum(e.amount_minor))::bigint AS minor
        FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.transaction_id
        WHERE e.account = ${account} AND (t.key LIKE 'sale:%' OR t.key LIKE 'refund:%')
        GROUP BY 1, 2 HAVING max(e.created_at) >= ${new Date(since.getTime() - DAY_MS)}`,
      this.db.$queryRaw<{ product_id: string; title: string; sales: bigint; naira: bigint; stars: bigint }[]>`
        SELECT o.product_id, p.title, count(DISTINCT o.id) FILTER (WHERE o.state = 'FULFILLED') AS sales,
               coalesce(-sum(e.amount_minor) FILTER (WHERE e.currency = 'NGN'), 0)::bigint AS naira,
               coalesce(-sum(e.amount_minor) FILTER (WHERE e.currency = 'XTR'), 0)::bigint AS stars
        FROM orders o
        JOIN products p ON p.id = o.product_id
        JOIN ledger_transactions t ON t.key IN ('sale:' || o.id, 'refund:' || o.id)
        JOIN ledger_entries e ON e.transaction_id = t.id AND e.account = ${account}
        WHERE o.creator_id = ${creatorId}::uuid
        GROUP BY o.product_id, p.title ORDER BY sales DESC, naira DESC, stars DESC LIMIT 5`,
      this.db.order.findMany({
        where: { creatorId, state: { in: ['FULFILLED', 'REFUNDED'] } },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { buyer: { select: { name: true } } },
      }),
      this.db.payout.findMany({ where: { creatorId }, orderBy: { createdAt: 'desc' }, take: 10 }),
    ]);

    const earned = new Map(perDay.map((row) => [`${row.currency} ${row.day}`, row.minor]));
    return {
      balances: [naira, stars].map(({ owed, payable }) => ({
        currency: owed.currency,
        payable,
        onHold: owed.minus(payable),
      })),
      days: Array.from({ length: DAYS }, (_, i) => {
        const day = lagosDay(new Date(since.getTime() + i * DAY_MS));
        return {
          day,
          naira: Money.of(earned.get(`NGN ${day}`) ?? 0n, 'NGN'),
          stars: Money.of(earned.get(`XTR ${day}`) ?? 0n, 'XTR'),
        };
      }),
      topProducts: top.map((row) => ({
        productId: row.product_id,
        title: row.title,
        sales: Number(row.sales),
        naira: Money.of(row.naira, 'NGN'),
        stars: Money.of(row.stars, 'XTR'),
      })),
      sales: sales.map((order) => ({
        id: order.id,
        title: order.title,
        // A first name is enough to feel like a person. Creators never get the email.
        buyer: order.buyer.name.split(' ')[0],
        earned: splitSale(Money.of(order.priceMinor, order.currency)).creator,
        refunded: order.state === 'REFUNDED',
        at: order.createdAt,
      })),
      payouts: payouts.map((payout) => ({
        id: payout.id,
        amount: Money.of(payout.amountMinor, payout.currency),
        state: payout.state,
        failureReason: payout.failureReason,
        at: payout.createdAt,
      })),
    };
  }
}
