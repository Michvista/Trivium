import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { Clock } from '../common/clock.js';
import { Database, isUniqueViolation, type Tx } from '../common/database.js';
import type { Order, OrderState, Payment, Provider, User } from '../generated/client.js';
import { enqueue, type Template } from '../jobs/outbox.js';
import { Ledger } from '../ledger/ledger.js';
import { PAYMENTS, type Payments } from '../payments/payments.js';
import { TelegramApi } from '../telegram/telegram-api.js';
import { assertMove } from './state-machine.js';

/** Longer than the provider's timeout. After this, whoever was asking is gone. */
const PAY_ATTEMPT_MS = 30_000;

export interface ProviderPayment {
  provider: Provider;
  /** Bachs charge ID or Telegram charge ID. */
  ref: string;
  /** The Bachs checkout it came from. */
  checkoutId?: string | null;
  feeMinor?: bigint | null;
  cause: string;
}

@Injectable()
export class Orders {
  private readonly log = new Logger('Orders');

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly ledger: Ledger,
    private readonly telegram: TelegramApi,
    @Inject(PAYMENTS) private readonly payments: Payments,
  ) {}

  async create(buyer: User, input: { productId: string; provider: Provider }, key: string): Promise<Order> {
    const { productId, provider } = input;
    if (provider === 'STARS' && !buyer.telegramId) {
      throw new ApiError(400, 'NEEDS_TELEGRAM', 'Stars only work inside Telegram.');
    }
    const requestHash = createHash('sha256').update(JSON.stringify({ productId, provider })).digest('hex');
    const order =
      (await this.findByKey(buyer.id, key, requestHash)) ?? (await this.insert(buyer, input, key, requestHash));
    return this.withPayUrl(order, buyer);
  }

  private async insert(
    buyer: User,
    { productId, provider }: { productId: string; provider: Provider },
    key: string,
    requestHash: string,
  ): Promise<Order> {
    const product = await this.db.product.findFirst({
      where: { id: productId, status: 'PUBLISHED' },
      include: { creator: true },
    });
    if (!product) throw new ApiError(404, 'PRODUCT_NOT_FOUND', 'This product is not for sale.');
    if (product.creator.userId === buyer.id) throw new ApiError(409, 'OWN_PRODUCT', 'This is your own product.');
    if (await this.owns(buyer.id, productId)) {
      throw new ApiError(409, 'ALREADY_OWNED', 'You already have this. It is in your library.');
    }
    try {
      return await this.db.$transaction(async (tx) => {
        const order = await tx.order.create({
          data: {
            buyerId: buyer.id,
            productId,
            creatorId: product.creatorId,
            title: product.title,
            ...(provider === 'STARS'
              ? { priceMinor: BigInt(product.priceStars), currency: 'XTR' }
              : { priceMinor: product.priceMinor, currency: product.currency }),
            provider,
            idempotencyKey: key,
            requestHash,
            createdAt: this.clock.now(),
          },
        });
        await this.event(tx, order.id, null, 'PENDING', 'order created');
        return order;
      });
    } catch (error) {
      // The unique constraint picked another request with this key as the winner.
      const winner = isUniqueViolation(error) ? await this.findByKey(buyer.id, key, requestHash) : null;
      if (!winner) throw error;
      return winner;
    }
  }

  /**
   * Asks the provider for somewhere to pay, outside any transaction. If there's
   * no clear answer the order stays PENDING without a link, and sending the same
   * request again retries with the same key at Bachs.
   */
  private async withPayUrl(order: Order, buyer: User): Promise<Order> {
    if (order.payUrl || order.state !== 'PENDING') return order;
    const now = this.clock.now();
    const { count } = await this.db.order.updateMany({
      where: {
        id: order.id,
        payUrl: null,
        OR: [{ payAttemptAt: null }, { payAttemptAt: { lt: new Date(now.getTime() - PAY_ATTEMPT_MS) } }],
      },
      data: { payAttemptAt: now },
    });
    // Somebody else is asking right now. One call is enough.
    if (count === 0) return this.db.order.findUniqueOrThrow({ where: { id: order.id } });

    try {
      const link =
        order.provider === 'STARS'
          ? { payUrl: await this.telegram.createInvoiceLink(order) }
          : await this.payments
              .createCheckout(order, buyer)
              .then(({ checkoutId, url }) => ({ checkoutId, payUrl: url }));
      return await this.db.order.update({ where: { id: order.id }, data: link });
    } catch (error) {
      this.log.warn(`No payment link for ${order.id}: ${error instanceof Error ? error.message : error}`);
      await this.db.order.update({ where: { id: order.id }, data: { payAttemptAt: null } });
      throw new ApiError(502, 'CHECKOUT_UNAVAILABLE', "We couldn't open the payment page. Try again: you won't be charged twice.");
    }
  }

  /**
   * The only function that changes an order's state. Locks the row, checks the
   * move and writes the event, all in the caller's transaction.
   */
  async move(tx: Tx, id: string, to: OrderState, cause: string, provenByProvider = false): Promise<Order> {
    const order = await this.lock(tx, id);
    assertMove(order.state, to, provenByProvider);
    await this.event(tx, id, order.state, to, cause);
    return tx.order.update({ where: { id }, data: { state: to, checkedAt: null } });
  }

  async lock(tx: Tx, id: string): Promise<Order> {
    await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
    return tx.order.findUniqueOrThrow({ where: { id } });
  }

  /**
   * Bachs webhooks, Telegram webhooks and the 10-minute check all end up here.
   * Returns false when we already knew.
   */
  async paid(tx: Tx, orderId: string, payment: ProviderPayment): Promise<boolean> {
    const order = await this.lock(tx, orderId);
    const known = await tx.payment.findMany({ where: { orderId } });
    const { provider, ref } = payment;
    if (known.some((earlier) => earlier.providerRef === ref)) return false;

    if (known.length > 0) {
      // One checkout is only paid once, so another ID for the same checkout is the same payment.
      if (payment.checkoutId && payment.checkoutId === order.checkoutId) return false;
      await tx.payment.create({ data: { orderId, provider, providerRef: ref } });
      await this.flag(tx, orderId, `paid again, refund ${ref}`);
      return false;
    }

    await tx.payment.create({ data: { orderId, provider, providerRef: ref, feeMinor: payment.feeMinor ?? null } });
    await this.move(tx, orderId, 'PAID', payment.cause, true);
    await enqueue(tx, 'fulfil', { orderId });
    return true;
  }

  /** Access, ledger and state together, or none of them. Running it again does nothing. */
  async fulfil(orderId: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const order = await this.lock(tx, orderId);
      if (order.state !== 'PAID') return;
      // Two orders from two tabs, both paid. They keep the product, and a person refunds one.
      const owned = await tx.entitlement.findFirst({
        where: { userId: order.buyerId, productId: order.productId, revokedAt: null },
      });
      if (owned) await this.flag(tx, orderId, `bought twice, the other order is ${owned.orderId}`);
      await tx.entitlement.create({
        data: { orderId, userId: order.buyerId, productId: order.productId, grantedAt: this.clock.now() },
      });
      await this.ledger.sale(tx, order);
      const payment = await this.mainPayment(tx, orderId);
      if (payment?.feeMinor) await this.ledger.providerFee(tx, order, payment.feeMinor);
      await this.move(tx, orderId, 'FULFILLED', 'access granted');
      await this.tell(tx, order.buyerId, 'order-confirmed', orderId);
      const creator = await tx.creator.findUniqueOrThrow({ where: { id: order.creatorId } });
      await this.tell(tx, creator.userId, 'new-sale', orderId);
    });
  }

  /** The first payment is the one that bought the product. A later one was a double payment. */
  mainPayment(tx: Tx, orderId: string): Promise<Payment | null> {
    return tx.payment.findFirst({ where: { orderId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  }

  /** The provider confirmed the money went back. */
  async refunded(tx: Tx, payment: Payment, cause: string): Promise<boolean> {
    const { orderId } = payment;
    const order = await this.lock(tx, orderId);
    if (order.state === 'REFUNDED') return false;
    // Giving a double payment back leaves the purchase alone.
    if ((await this.mainPayment(tx, orderId))?.id !== payment.id) return false;
    await this.move(tx, orderId, 'REFUNDED', cause, true);
    await tx.entitlement.updateMany({ where: { orderId, revokedAt: null }, data: { revokedAt: this.clock.now() } });
    await this.ledger.refund(tx, orderId);
    await this.tell(tx, order.buyerId, 'refunded', orderId);
    return true;
  }

  async flag(tx: Tx, orderId: string, why: string): Promise<void> {
    this.log.error(`Order ${orderId} needs a person: ${why}`);
    await tx.order.update({ where: { id: orderId }, data: { needsHuman: why } });
  }

  async owns(userId: string, productId: string): Promise<boolean> {
    return (await this.db.entitlement.count({ where: { userId, productId, revokedAt: null } })) > 0;
  }

  /** One job per channel, so a broken email can't repeat a Telegram message. */
  private async tell(tx: Tx, userId: string, template: Template, orderId: string) {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.email) await enqueue(tx, 'notify', { template, channel: 'email', orderId });
    if (user.telegramId) await enqueue(tx, 'notify', { template, channel: 'telegram', orderId });
  }

  private async event(tx: Tx, orderId: string, fromState: OrderState | null, toState: OrderState, cause: string) {
    await tx.orderEvent.create({ data: { orderId, fromState, toState, cause, at: this.clock.now() } });
  }

  private async findByKey(buyerId: string, idempotencyKey: string, requestHash: string): Promise<Order | null> {
    const order = await this.db.order.findUnique({ where: { buyerId_idempotencyKey: { buyerId, idempotencyKey } } });
    if (order && order.requestHash !== requestHash) {
      throw new ApiError(409, 'KEY_REUSED', 'This Idempotency-Key was used for a different order.');
    }
    return order;
  }
}
