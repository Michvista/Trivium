import { Inject, Injectable, Logger } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { Database } from '../common/database.js';
import type { Order } from '../generated/client.js';
import { Orders } from '../orders/orders.js';
import { PAYMENTS, type Payments } from '../payments/payments.js';
import { Payouts } from '../payouts/payouts.js';

const MINUTE = 60_000;

/** Every 10 minutes: asks about anything that has gone quiet. Webhooks can fail, so we don't rely on them. */
@Injectable()
export class Reconcile {
  private readonly log = new Logger('Reconcile');

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly orders: Orders,
    private readonly payouts: Payouts,
    @Inject(PAYMENTS) private readonly payments: Payments,
  ) {}

  async run(): Promise<void> {
    const ago = (minutes: number) => new Date(this.clock.now().getTime() - minutes * MINUTE);

    const withCheckout = await this.db.order.findMany({
      where: { state: 'PENDING', checkoutId: { not: null }, createdAt: { lt: ago(10) } },
      orderBy: { checkedAt: { sort: 'asc', nulls: 'first' } },
      take: 200,
    });
    for (const order of withCheckout) await this.each(order, () => this.askBachs(order));

    // Nothing to ask about here. Telegram has no lookup for one invoice, and the
    // others never got a checkout. If a payment does turn up later it still counts.
    const abandoned = await this.db.order.findMany({
      where: { state: 'PENDING', checkoutId: null, createdAt: { lt: ago(60) } },
      take: 200,
    });
    for (const order of abandoned) await this.each(order, () => this.expire(order, 'no payment within an hour'));

    // Paid, but the job got lost, for example because Redis was wiped.
    const stuck = await this.db.order.findMany({
      where: { state: 'PAID', events: { some: { toState: 'PAID', at: { lt: ago(10) } } } },
      take: 200,
    });
    for (const order of stuck) await this.each(order, () => this.orders.fulfil(order.id));

    await this.payouts.reconcile();
  }

  private async askBachs(order: Order): Promise<void> {
    const checkoutId = order.checkoutId!;
    const { status, chargeId } = await this.payments.checkout(checkoutId);
    if (status === 'paid') {
      await this.db.$transaction((tx) =>
        this.orders.paid(tx, order.id, {
          provider: 'BACHS',
          ref: chargeId ?? checkoutId,
          checkoutId,
          cause: 'asked Bachs',
        }),
      );
      this.log.warn(`Order ${order.id} was paid but no webhook told us`);
    } else if (status === 'expired') {
      await this.expire(order, 'asked Bachs');
    } else {
      await this.db.order.update({ where: { id: order.id }, data: { checkedAt: this.clock.now() } });
    }
  }

  private async expire(order: Order, cause: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const { state } = await this.orders.lock(tx, order.id);
      if (state === 'PENDING') await this.orders.move(tx, order.id, 'EXPIRED', cause);
    });
  }

  private async each(order: Order, check: () => Promise<void>): Promise<void> {
    try {
      await check();
    } catch (error) {
      this.log.warn(`Could not check order ${order.id}: ${error}`);
    }
  }
}
