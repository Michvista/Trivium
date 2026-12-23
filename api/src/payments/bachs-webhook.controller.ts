import { Controller, Headers, HttpCode, Inject, Post, type RawBodyRequest, Req } from '@nestjs/common';
import { BachsWebhookError, type WebhookEvent, webhooks } from '@bachs/sdk';
import type { Request } from 'express';
import { z } from 'zod';
import { ApiError } from '../common/api-error.js';
import type { Tx } from '../common/database.js';
import { CONFIG, type Config } from '../config.js';
import type { Order } from '../generated/client.js';
import { Money } from '../money/money.js';
import { Orders } from '../orders/orders.js';
import { Payouts } from '../payouts/payouts.js';
import { refundReference } from './bachs-payments.js';
import { Inbox, type Outcome } from './inbox.js';

const text = z.string().nullish();
const CheckoutData = z.object({ checkout_id: text, reference: text });
const CollectionData = CheckoutData.extend({ charge_id: text, processing_fee: text, processing_fee_currency: text });
const RefundData = z.object({ charge_id: text, reference: text });
const PayoutData = z.object({ withdrawal_id: z.string(), reference: text, error: text });

@Controller('api/webhooks/bachs')
export class BachsWebhookController {
  constructor(
    private readonly inbox: Inbox,
    private readonly orders: Orders,
    private readonly payouts: Payouts,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Checks the exact bytes, saves, answers. Emails and files wait for the worker. */
  @Post()
  @HttpCode(200)
  async receive(
    @Req() request: RawBodyRequest<Request>,
    @Headers() headers: Record<string, string | string[] | undefined>,
  ) {
    let event: WebhookEvent;
    try {
      event = webhooks.constructEvent(request.rawBody ?? '', headers, this.config.BACHS_WEBHOOK_SECRET);
    } catch (error) {
      if (!(error instanceof BachsWebhookError)) throw error;
      throw new ApiError(400, 'BAD_SIGNATURE', 'This webhook could not be verified.');
    }
    const { id, type } = event;
    const outcome = await this.inbox.once({ provider: 'BACHS', id, type, payload: event }, (tx) => this.apply(tx, event));
    return { received: true, outcome };
  }

  private async apply(tx: Tx, event: WebhookEvent): Promise<Outcome> {
    switch (event.type) {
      case 'collection.succeeded': {
        const data = CollectionData.parse(event.data);
        const order = await this.findOrder(tx, data);
        if (!order) return 'unmatched';
        const fee =
          data.processing_fee && data.processing_fee_currency === order.currency
            ? Money.parse(data.processing_fee, order.currency).minor
            : null;
        // Buyers may pay in another currency, so the amount is not compared with our price.
        const isNew = await this.orders.paid(tx, order.id, {
          provider: 'BACHS',
          ref: data.charge_id ?? event.id,
          checkoutId: data.checkout_id,
          feeMinor: fee,
          cause: event.type,
        });
        return isNew ? 'applied' : 'ignored';
      }
      case 'checkout.expired': {
        const order = await this.findOrder(tx, CheckoutData.parse(event.data));
        if (!order) return 'unmatched';
        if ((await this.orders.lock(tx, order.id)).state !== 'PENDING') return 'ignored';
        await this.orders.move(tx, order.id, 'EXPIRED', event.type);
        return 'applied';
      }
      case 'refund.paid': {
        const data = RefundData.parse(event.data);
        const payment = data.charge_id
          ? await tx.payment.findUnique({
              where: { provider_providerRef: { provider: 'BACHS', providerRef: data.charge_id } },
            })
          : null;
        if (!payment) return 'unmatched';
        if (data.reference !== refundReference(payment.orderId)) {
          // Made in the Bachs dashboard, perhaps for part of the price. We can't tell what it means.
          await this.orders.flag(tx, payment.orderId, `refunded outside Trivium, event ${event.id}`);
          return 'flagged';
        }
        return (await this.orders.refunded(tx, payment, event.type)) ? 'applied' : 'ignored';
      }
      case 'refund.failed': {
        const orderId = RefundData.parse(event.data).reference?.replace('refund-', '');
        const order = z.uuid().safeParse(orderId).success
          ? await tx.order.findUnique({ where: { id: orderId! } })
          : null;
        if (!order) return 'unmatched';
        await this.orders.flag(tx, order.id, 'Bachs could not refund it');
        return 'flagged';
      }
      case 'payout.paid':
      case 'payout.failed': {
        const data = PayoutData.parse(event.data);
        return this.payouts.apply(tx, data.reference, {
          id: data.withdrawal_id,
          status: event.type === 'payout.paid' ? 'paid' : 'failed',
          failureReason: data.error ?? null,
        });
      }
      default:
        // checkout.completed is kept but does nothing: collection.succeeded is the one that pays.
        // collection.failed does nothing either, because the buyer may try another card.
        return 'ignored';
    }
  }

  /**
   * By the checkout we stored. If we never got to store one, because creating it
   * timed out, then by our own order ID, which only we could have put there.
   */
  private async findOrder(tx: Tx, data: z.infer<typeof CheckoutData>): Promise<Order | null> {
    if (!data.checkout_id) return null;
    const stored = await tx.order.findUnique({ where: { checkoutId: data.checkout_id } });
    if (stored) return stored;
    if (!z.uuid().safeParse(data.reference).success) return null;
    const { count } = await tx.order.updateMany({
      where: { id: data.reference!, provider: 'BACHS', checkoutId: null },
      data: { checkoutId: data.checkout_id },
    });
    return count === 1 ? tx.order.findUnique({ where: { id: data.reference! } }) : null;
  }
}
