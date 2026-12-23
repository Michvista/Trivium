import type { FakeWorld } from './world.js';

export interface Checkout {
  id: string;
  reference: string;
  title: string;
  amount: string;
  currency: string;
  status: 'open' | 'completed' | 'expired';
  chargeId: string | null;
  successUrl: string;
  cancelUrl: string;
  createdAt: Date;
  expiresAt: Date;
}

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const page = (title: string, body: string) => `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>${title}</title><style>
body{font:16px/1.5 system-ui,sans-serif;max-width:440px;margin:0 auto;padding:40px 20px;color:#222;background:#f6f6f4}
.test{background:#222;color:#fff;padding:6px 10px;font-size:14px;display:inline-block}
.amount{font-size:32px;font-weight:700;margin:4px 0 24px}form{margin:0 0 10px}
button{width:100%;font:inherit;padding:13px;border:1px solid #222;background:#fff;cursor:pointer}
.main{background:#222;color:#fff}.bad{color:#a11}a{color:inherit}article{background:#fff;padding:12px 16px;margin:0 0 10px}
</style><p class="test">Local fake. No money moves.</p>${body}</html>`;

export function checkoutPage(checkout: Checkout, blocked: boolean): string {
  const action = (name: string, label: string, main = false) =>
    `<form method="post" action="/pay/${checkout.id}/${name}"><button${main ? ' class="main"' : ''}>${label}</button></form>`;
  if (checkout.status !== 'open') return page('Checkout', `<p>This checkout is ${checkout.status}.</p>`);
  return page(
    'Checkout',
    `<p>${escape(checkout.title)}</p><p class="amount">${checkout.currency} ${escape(checkout.amount)}</p>
    <script>if(location.search.includes('failed'))document.write('<p class="bad">The card was declined. Try another way to pay.</p>')</script>
    ${blocked ? '<p class="bad">Webhooks are blocked.</p>' : ''}
    ${action('card', 'Pay by card', true)}${action('bank', 'Pay by bank transfer')}
    ${action('fail', 'Use a card that gets declined')}${action('expire', 'Let the checkout expire')}
    <p><a href="${escape(checkout.cancelUrl)}">Go back without paying</a></p>`,
  );
}

export function inboxPage(world: FakeWorld): string {
  const emails = world.emails.map((email) => `<article><b>${escape(email.subject)}</b><br>to ${escape(email.to)}</article>`);
  const messages = world.messages.map((sent) => `<article>${escape(sent.text)}<br>to ${sent.chatId}</article>`);
  return page(
    'Fakes',
    `<form method="post" action="/switch"><button>Webhooks are ${world.webhooksBlocked ? 'blocked. Unblock them' : 'on. Block them'}</button></form>
    <h2>Emails</h2>${emails.reverse().join('') || '<p>None yet.</p>'}
    <h2>Telegram messages</h2>${messages.reverse().join('') || '<p>None yet.</p>'}`,
  );
}
