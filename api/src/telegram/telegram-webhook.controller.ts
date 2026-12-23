import { timingSafeEqual } from 'node:crypto';
import { Body, Controller, Headers, HttpCode, Inject, Logger, Post } from '@nestjs/common';
import { z } from 'zod';
import { sha256 } from '../auth/passwords.js';
import { ApiError } from '../common/api-error.js';
import { Database } from '../common/database.js';
import { CONFIG, type Config } from '../config.js';
import { Orders } from '../orders/orders.js';
import { Inbox } from '../payments/inbox.js';
import { TelegramApi } from './telegram-api.js';

const From = z.object({ id: z.number().int() });
const Charge = {
  currency: z.string(),
  total_amount: z.number().int(),
  invoice_payload: z.string(),
};
const PreCheckout = z.object({ id: z.string(), from: From, ...Charge });
const Payment = z.object({ ...Charge, telegram_payment_charge_id: z.string().min(1) });
const Update = z.object({
  update_id: z.number().int(),
  pre_checkout_query: PreCheckout.optional(),
  message: z
    .object({
      from: From.optional(),
      text: z.string().optional(),
      successful_payment: Payment.optional(),
      refunded_payment: Payment.optional(),
    })
    .optional(),
});

const REPLIES: Record<string, string> = {
  '/start': 'Welcome to Trivium: ebooks, templates and recipe packs by African creators. Open the shop below.',
  '/paysupport':
    'Problem with a payment? Reply here with what you bought and what went wrong, and a person will look at it. We can refund Stars to your account. Telegram support cannot help with purchases made here.',
  '/support': 'Reply here with your question and a person will answer.',
  '/terms':
    'You are buying a digital file for your own use. You keep access even if the creator stops selling it. If a file is broken or not as described, use /paysupport for a refund.',
};

@Controller('api/webhooks/telegram')
export class TelegramWebhookController {
  private readonly log = new Logger('Telegram');

  constructor(
    private readonly db: Database,
    private readonly inbox: Inbox,
    private readonly orders: Orders,
    private readonly telegram: TelegramApi,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  @Post()
  @HttpCode(200)
  async receive(@Headers('x-telegram-bot-api-secret-token') secret: string | undefined, @Body() body: unknown) {
    // Not the initData hash: updates carry the secret we chose in setWebhook.
    const matches = timingSafeEqual(
      Buffer.from(sha256(secret ?? '')),
      Buffer.from(sha256(this.config.TELEGRAM_WEBHOOK_SECRET)),
    );
    if (!matches) throw new ApiError(401, 'BAD_SECRET', 'This update could not be verified.');

    const parsed = Update.safeParse(body);
    if (!parsed.success) return { ok: true }; // a kind of update we don't use
    const { pre_checkout_query: query, message } = parsed.data;

    // Answered right here. A queue could miss the 10 seconds.
    if (query) await this.telegram.answerPreCheckout(query.id, await this.problemWith(query));
    if (message?.successful_payment) await this.paid(message.successful_payment, message.from?.id);
    if (message?.refunded_payment) await this.refunded(message.refunded_payment);
    if (message?.text && message.from) await this.reply(message.from.id, message.text);
    return { ok: true };
  }

  /** The last chance to say no. Saying yes is still not a payment. */
  private async problemWith(query: z.infer<typeof PreCheckout>): Promise<string | null> {
    const order = z.uuid().safeParse(query.invoice_payload).success
      ? await this.db.order.findUnique({
          where: { id: query.invoice_payload },
          include: { buyer: true, product: true },
        })
      : null;
    if (!order || order.provider !== 'STARS') return "We can't find this order. Please start again.";
    if (order.buyer.telegramId !== BigInt(query.from.id)) return 'This order belongs to someone else.';
    if (query.currency !== 'XTR' || BigInt(query.total_amount) !== order.priceMinor) return 'The price has changed. Please start again.';
    if (order.state !== 'PENDING') return 'This order is already finished. Please start again.';
    if (order.product.status !== 'PUBLISHED') return 'This product is no longer for sale.';
    if (await this.orders.owns(order.buyerId, order.productId)) return 'You already have this. It is in your library.';
    return null;
  }

  /** The same path as Bachs: saved once, marked paid, written to the outbox. */
  private async paid(payment: z.infer<typeof Payment>, from: number | undefined): Promise<void> {
    const id = payment.telegram_payment_charge_id;
    await this.inbox.once({ provider: 'STARS', id, type: 'successful_payment', payload: { ...payment, from } }, async (tx) => {
      const order = z.uuid().safeParse(payment.invoice_payload).success
        ? await tx.order.findUnique({ where: { id: payment.invoice_payload } })
        : null;
      if (!order || order.provider !== 'STARS' || payment.currency !== 'XTR') {
        this.log.error(`Stars payment ${id} matches no order`);
        return 'unmatched';
      }
      if (BigInt(payment.total_amount) !== order.priceMinor) {
        await this.orders.flag(tx, order.id, `paid ${payment.total_amount} Stars, expected ${order.priceMinor}`);
        return 'flagged';
      }
      const isNew = await this.orders.paid(tx, order.id, { provider: 'STARS', ref: id, cause: 'successful_payment' });
      return isNew ? 'applied' : 'ignored';
    });
  }

  private async refunded(payment: z.infer<typeof Payment>): Promise<void> {
    const ref = payment.telegram_payment_charge_id;
    await this.inbox.once(
      { provider: 'STARS', id: `refund:${ref}`, type: 'refunded_payment', payload: payment },
      async (tx) => {
        const known = await tx.payment.findUnique({
          where: { provider_providerRef: { provider: 'STARS', providerRef: ref } },
        });
        if (!known) return 'unmatched';
        return (await this.orders.refunded(tx, known, 'refunded_payment')) ? 'applied' : 'ignored';
      },
    );
  }

  private async reply(chat: number, text: string): Promise<void> {
    const command = text.split(/[\s@]/)[0]!;
    const answer = REPLIES[command];
    if (!answer) return;
    const button = command === '/start' ? { text: 'Open Trivium' } : undefined;
    // A failed reply is not worth making Telegram send the whole update again.
    await this.telegram.sendMessage(chat, answer, button).catch((error: unknown) => this.log.warn(String(error)));
  }
}
