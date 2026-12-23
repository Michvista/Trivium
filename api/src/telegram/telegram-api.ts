import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, type Config } from '../config.js';
import type { Order } from '../generated/client.js';

export class TelegramError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

@Injectable()
export class TelegramApi {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  /** Digital goods inside Telegram are paid in Stars: currency XTR, no provider token. */
  createInvoiceLink(order: Order): Promise<string> {
    return this.call<string>('createInvoiceLink', {
      title: order.title.slice(0, 32),
      description: order.title.slice(0, 255),
      payload: order.id,
      provider_token: '',
      currency: 'XTR',
      prices: [{ label: order.title.slice(0, 32), amount: Number(order.priceMinor) }],
    });
  }

  /** Telegram cancels the payment if this takes more than 10 seconds. */
  async answerPreCheckout(id: string, problem: string | null): Promise<void> {
    await this.call('answerPreCheckoutQuery', {
      pre_checkout_query_id: id,
      ok: problem === null,
      ...(problem === null ? {} : { error_message: problem }),
    });
  }

  async refundStars(telegramId: bigint, chargeId: string): Promise<void> {
    try {
      await this.call('refundStarPayment', { user_id: Number(telegramId), telegram_payment_charge_id: chargeId });
    } catch (error) {
      // We asked before and didn't hear the answer. It's refunded either way.
      if (error instanceof TelegramError && error.message.includes('CHARGE_ALREADY_REFUNDED')) return;
      throw error;
    }
  }

  async sendMessage(telegramId: bigint | number, text: string, button?: { text: string; page?: string }): Promise<void> {
    await this.call('sendMessage', {
      chat_id: Number(telegramId),
      text,
      ...(button
        ? {
            reply_markup: {
              inline_keyboard: [[{ text: button.text, web_app: { url: `${this.config.API_URL}/app/${button.page ? `?page=${button.page}` : ''}` } }]],
            },
          }
        : {}),
    });
  }

  async setWebhook(): Promise<void> {
    await this.call('setWebhook', {
      url: `${this.config.API_URL}/api/webhooks/telegram`,
      secret_token: this.config.TELEGRAM_WEBHOOK_SECRET,
      allowed_updates: ['message', 'pre_checkout_query'],
    });
  }

  private async call<T>(method: string, params: object): Promise<T> {
    const { TELEGRAM_API_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_TEST_ENV } = this.config;
    const path = `/bot${TELEGRAM_BOT_TOKEN}${TELEGRAM_TEST_ENV ? '/test' : ''}/${method}`;
    let body: { ok: boolean; result?: T; description?: string; error_code?: number };
    try {
      const response = await fetch(TELEGRAM_API_URL + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(8_000),
      });
      body = (await response.json()) as typeof body;
    } catch {
      // The original error can contain the URL, and the URL contains the bot token.
      throw new TelegramError(0, `Telegram did not answer ${method}`);
    }
    if (!body.ok) throw new TelegramError(body.error_code ?? 0, body.description ?? `Telegram refused ${method}`);
    return body.result as T;
  }
}
