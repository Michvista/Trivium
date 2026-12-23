import { Inject, Injectable, Logger } from '@nestjs/common';
import { Database } from '../common/database.js';
import { CONFIG, type Config } from '../config.js';
import type { Topics } from '../jobs/outbox.js';
import { TelegramApi, TelegramError } from '../telegram/telegram-api.js';
import { html, write } from './templates.js';

@Injectable()
export class Notifications {
  private readonly log = new Logger('Notifications');

  constructor(
    private readonly db: Database,
    private readonly telegram: TelegramApi,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async send({ template, channel, orderId }: Topics['notify']): Promise<void> {
    const order = await this.db.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { buyer: true, creator: { include: { user: true } } },
    });
    const person = template === 'new-sale' ? order.creator.user : order.buyer;
    const message = write(template, order);

    if (channel === 'email') {
      if (person.email) await this.email(person.email, message.subject, html(message, this.config.WEB_URL), `${template}-${orderId}`);
      return;
    }
    if (!person.telegramId) return;
    // Only buyers get a button. The dashboard is on the web.
    const button = template === 'order-confirmed' ? { text: 'Open my purchases', page: 'purchases' } : undefined;
    try {
      await this.telegram.sendMessage(person.telegramId, message.body, button);
    } catch (error) {
      if (!(error instanceof TelegramError) || error.code !== 403) throw error;
      this.log.log(`${person.id} blocked the bot. Not trying again.`);
    }
  }

  private async email(to: string, subject: string, body: string, key: string): Promise<void> {
    const { RESEND_API_KEY, RESEND_API_URL, EMAIL_FROM } = this.config;
    if (!RESEND_API_KEY) return void this.log.log(`Email not sent, there is no RESEND_API_KEY: "${subject}"`);
    const response = await fetch(`${RESEND_API_URL}/emails`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${RESEND_API_KEY}`,
        'content-type': 'application/json',
        'idempotency-key': key, // a retry can't send it twice
      },
      body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, html: body }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Resend answered ${response.status}`);
  }
}
