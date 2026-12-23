import type { Order } from '../generated/client.js';
import type { Template } from '../jobs/outbox.js';
import { Money, splitSale } from '../money/money.js';

export interface Message {
  subject: string;
  body: string;
  /** A page on the web, for the email's button. */
  link: { text: string; path: string };
}

export function describe(money: Money): string {
  const [whole, fraction] = money.toDecimal().split('.') as [string, string?];
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  if (money.currency === 'XTR') return `${grouped} Stars`;
  const symbol = money.currency === 'NGN' ? '₦' : '$';
  return symbol + grouped + (fraction && fraction !== '00' ? `.${fraction}` : '');
}

/** Never links to a file. Links leak, and the library checks who is asking. */
export function write(template: Template, order: Order): Message {
  const price = Money.of(order.priceMinor, order.currency);
  switch (template) {
    case 'order-confirmed':
      return {
        subject: `${order.title} is yours`,
        body: `You paid ${describe(price)} for "${order.title}". It is in your library, ready to download whenever you like.`,
        link: { text: 'Open my library', path: '/library' },
      };
    case 'new-sale':
      return {
        subject: `You sold ${order.title}`,
        body: `Someone bought "${order.title}" for ${describe(price)}. Your share is ${describe(splitSale(price).creator)}. It is released after 7 days.`,
        link: { text: 'See my sales', path: '/dashboard' },
      };
    case 'refunded':
      return {
        subject: `Your refund for ${order.title}`,
        body: `We returned ${describe(price)} for "${order.title}". It is no longer in your library.`,
        link: { text: 'Browse Trivium', path: '/marketplace' },
      };
  }
}

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export const html = (message: Message, webUrl: string): string => `<!doctype html>
<body style="margin:0;padding:32px 16px;background:#fbf6ec;font:16px/1.5 system-ui,sans-serif;color:#23211f">
<div style="max-width:480px;margin:auto">
<p style="font-weight:700;font-size:20px;margin:0 0 24px">Trivium</p>
<p>${escape(message.body)}</p>
<p style="margin:28px 0"><a href="${webUrl}${message.link.path}" style="background:#b3261a;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none">${escape(message.link.text)}</a></p>
</div></body>`;
