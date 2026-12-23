import { Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Auth } from '../auth/guard.js';
import { ApiError } from '../common/api-error.js';
import { Clock } from '../common/clock.js';
import { Database } from '../common/database.js';
import { enqueue, type Topic, type Topics } from '../jobs/outbox.js';
import { Money } from '../money/money.js';
import { Orders } from '../orders/orders.js';
import { PaymentRefused, PAYMENTS, type Payments } from '../payments/payments.js';
import { TelegramApi, TelegramError } from '../telegram/telegram-api.js';

@Controller('api/admin')
export class AdminController {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly orders: Orders,
    private readonly telegram: TelegramApi,
    @Inject(PAYMENTS) private readonly payments: Payments,
  ) {}

  @Get('failed-jobs')
  @Auth('ADMIN')
  failedJobs() {
    return this.db.failedJob.findMany({ where: { retriedAt: null }, orderBy: { failedAt: 'desc' }, take: 100 });
  }

  /** Goes back through the outbox like anything else. */
  @Post('failed-jobs/:id/retry')
  @HttpCode(204)
  @Auth('ADMIN')
  async retry(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.$transaction(async (tx) => {
      const { count } = await tx.failedJob.updateMany({
        where: { id, retriedAt: null },
        data: { retriedAt: this.clock.now() },
      });
      if (count === 0) throw new ApiError(404, 'JOB_NOT_FOUND', 'No failed job with that ID is waiting.');
      const job = await tx.failedJob.findUniqueOrThrow({ where: { id } });
      await enqueue(tx, job.topic as Topic, job.payload as unknown as Topics[Topic]);
    });
  }

  @Get('orders/attention')
  @Auth('ADMIN')
  async attention() {
    const orders = await this.db.order.findMany({
      where: { needsHuman: { not: null } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { payments: true },
    });
    return orders.map((order) => ({
      id: order.id,
      title: order.title,
      state: order.state,
      price: Money.of(order.priceMinor, order.currency),
      why: order.needsHuman,
      payments: order.payments.map(({ provider, providerRef }) => ({ provider, ref: providerRef })),
    }));
  }

  @Post('orders/:id/settled')
  @HttpCode(204)
  @Auth('ADMIN')
  async settled(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.order.updateMany({ where: { id }, data: { needsHuman: null } });
  }

  /**
   * Telegram answers straight away. Bachs only accepts the request here, and the
   * order changes when the refund.paid webhook says the money went back.
   */
  @Post('orders/:id/refund')
  @HttpCode(202)
  @Auth('ADMIN')
  async refund(@Param('id', ParseUUIDPipe) id: string) {
    const order = await this.db.order.findUnique({ where: { id }, include: { buyer: true } });
    if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'No such order.');
    const payment = await this.orders.mainPayment(this.db, id);
    if (!payment || !['PAID', 'FULFILLED'].includes(order.state)) {
      throw new ApiError(409, 'NOT_REFUNDABLE', `An order that is ${order.state} can't be refunded.`);
    }
    try {
      if (order.provider === 'BACHS') {
        await this.payments.refund(order, payment.providerRef);
      } else {
        await this.telegram.refundStars(order.buyer.telegramId!, payment.providerRef);
        await this.db.$transaction((tx) => this.orders.refunded(tx, payment, 'refundStarPayment'));
      }
    } catch (error) {
      if (!(error instanceof PaymentRefused || error instanceof TelegramError)) throw error;
      throw new ApiError(409, 'REFUND_REFUSED', error.message);
    }
    const { state } = await this.db.order.findUniqueOrThrow({ where: { id } });
    return { id, state };
  }
}
