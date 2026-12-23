import { createHmac, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express, { type Express, type Request, type Response } from 'express';
import { signInitData } from '../auth/telegram-init-data.js';
import { type Checkout, checkoutPage, inboxPage } from './pages.js';

export interface FakeSettings {
  /** Where the real API is. Webhooks go there. */
  apiUrl: string;
  bachsWebhookSecret: string;
  telegramBotToken: string;
  telegramWebhookSecret: string;
}

interface FakePayout {
  id: string;
  reference: string;
  amount: string;
  destination: string;
  status: 'processing' | 'completed' | 'failed';
}
interface Invoice {
  id: string;
  title: string;
  payload: string;
  amount: number;
}

/**
 * Bachs, Telegram and Resend on one local port, for development and tests. The
 * app talks to it over HTTP with the real SDK, so only the addresses differ.
 */
export class FakeWorld {
  readonly checkouts = new Map<string, Checkout>();
  readonly payouts = new Map<string, FakePayout>();
  readonly invoices = new Map<string, Invoice>();
  readonly charges = new Map<string, { telegramId: number; invoice: Invoice; refunded: boolean }>();
  readonly emails: { to: string; subject: string; html: string }[] = [];
  readonly messages: { chatId: number; text: string }[] = [];
  /** Every request that reached Bachs, as "METHOD /path". */
  readonly calls: string[] = [];

  /** Things that go wrong. */
  webhooksBlocked = false;
  emailDown = false;
  blockedBot = new Set<number>();
  /** Bachs does the work but the answer never arrives. Counts down. */
  dropNextAnswers = 0;
  payoutOutcome: 'paid' | 'failed' | 'pending' | 'refused' = 'paid';

  url = '';
  apiUrl: string;
  private server?: Server;
  private readonly answered = new Map<string, unknown>();
  private readonly preCheckouts = new Map<string, (answer: { ok: boolean; error?: string }) => void>();
  private updateId = 1;

  constructor(private readonly settings: FakeSettings) {
    this.apiUrl = settings.apiUrl;
  }

  async start(port = 0): Promise<string> {
    const app = this.routes();
    this.server = await new Promise<Server>((resolve) => {
      const server = app.listen(port, () => resolve(server));
    });
    this.url = `http://localhost:${(this.server.address() as AddressInfo).port}`;
    return this.url;
  }

  async stop(): Promise<void> {
    this.server?.closeAllConnections();
    await new Promise((resolve) => this.server?.close(resolve) ?? resolve(null));
  }

  reset(): void {
    for (const store of [this.checkouts, this.payouts, this.invoices, this.charges, this.answered]) store.clear();
    for (const list of [this.emails, this.messages, this.calls]) list.length = 0;
    this.webhooksBlocked = this.emailDown = false;
    this.blockedBot.clear();
    this.dropNextAnswers = 0;
    this.payoutOutcome = 'paid';
  }

  // ---- Bachs ----

  signed(event: object): { body: string; headers: Record<string, string> } {
    const body = JSON.stringify({ organization_id: 'org_local', created_at: new Date().toISOString(), ...event });
    const time = Math.floor(Date.now() / 1000);
    const signature = createHmac('sha256', this.settings.bachsWebhookSecret).update(`${time}.${body}`).digest('hex');
    return {
      body,
      headers: { 'content-type': 'application/json', 'x-bachs-signature-v2': `t=${time},v1=${signature}` },
    };
  }

  /** Sends a signed event, unless webhooks are "blocked". Returns the event so a test can send it again. */
  async bachsEvent(type: string, data: object, id = `evt_${randomUUID()}`) {
    const event = { id, type, data };
    if (!this.webhooksBlocked) await this.sendBachs(event);
    return event;
  }

  async sendBachs(event: object): Promise<number> {
    const { body, headers } = this.signed(event);
    const response = await fetch(`${this.apiUrl}/api/webhooks/bachs`, { method: 'POST', headers, body });
    return response.status;
  }

  async payCheckout(id: string, method: 'card' | 'bank' = 'card') {
    const checkout = this.checkouts.get(id)!;
    if (checkout.status !== 'open') return;
    checkout.status = 'completed';
    checkout.chargeId = `ch_${randomUUID().slice(0, 12)}`;
    const { chargeId, reference, amount, currency } = checkout;
    const event = await this.bachsEvent('collection.succeeded', {
      charge_id: chargeId, checkout_id: id, reference, amount, currency, payment_method: method,
      processing_fee: (Number(amount) * 0.015).toFixed(2), processing_fee_currency: currency,
    });
    await this.bachsEvent('checkout.completed', {
      checkout_id: id, status: 'completed', payment_status: 'paid', reference, charge: { id: chargeId },
    });
    return event;
  }

  async failCheckout(id: string) {
    const { reference, amount, currency } = this.checkouts.get(id)!;
    await this.bachsEvent('collection.failed', { charge_id: null, checkout_id: id, reference, amount, currency });
  }

  async expireCheckout(id: string) {
    const checkout = this.checkouts.get(id)!;
    if (checkout.status !== 'open') return;
    checkout.status = 'expired';
    await this.bachsEvent('checkout.expired', { checkout_id: id, status: 'expired', reference: checkout.reference });
  }

  // ---- Telegram ----

  initData(user: { id: number; first_name: string }, authDate = new Date()): string {
    const fields = new URLSearchParams({
      auth_date: String(Math.floor(authDate.getTime() / 1000)),
      query_id: randomUUID(),
      user: JSON.stringify(user),
    });
    fields.set('hash', signInitData(fields, this.settings.telegramBotToken));
    return fields.toString();
  }

  async telegramUpdate(update: object, secret = this.settings.telegramWebhookSecret): Promise<number> {
    const response = await fetch(`${this.apiUrl}/api/webhooks/telegram`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
      body: JSON.stringify({ update_id: this.updateId++, ...update }),
    });
    return response.status;
  }

  /** What Telegram does when someone taps Pay: ask the bot, then charge, then tell the bot. */
  async payInvoice(link: string, telegramId: number): Promise<{ status: 'paid' | 'failed'; error?: string; update?: object }> {
    const invoice = this.invoices.get(link.split('/').at(-1)!)!;
    const from = { id: telegramId, first_name: 'Buyer' };
    const charge = { currency: 'XTR', total_amount: invoice.amount, invoice_payload: invoice.payload };
    const queryId = randomUUID();
    const answer = new Promise<{ ok: boolean; error?: string }>((resolve) => {
      this.preCheckouts.set(queryId, resolve);
      setTimeout(() => resolve({ ok: false, error: 'The shop did not answer in time.' }), 10_000).unref();
    });
    await this.telegramUpdate({ pre_checkout_query: { id: queryId, from, ...charge } });
    const { ok, error } = await answer;
    if (!ok) return { status: 'failed', ...(error ? { error } : {}) };

    const chargeId = `stars_${randomUUID()}`;
    this.charges.set(chargeId, { telegramId, invoice, refunded: false });
    const update = { message: { from, successful_payment: { ...charge, telegram_payment_charge_id: chargeId } } };
    if (!this.webhooksBlocked) await this.telegramUpdate(update);
    return { status: 'paid', update };
  }

  // ---- HTTP ----

  private routes(): Express {
    const app = express();
    app.use(express.json(), express.urlencoded({ extended: false }));
    // The mini app calls the pay and login helpers from its own origin.
    app.use((_req, res, next) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'content-type');
      next();
    });
    app.use('/v1', (req, res, next) => {
      this.calls.push(`${req.method} /v1${req.path}`);
      if (!req.headers.authorization?.startsWith('Bearer sk_sandbox_')) {
        return void res.status(401).json({ detail: 'Invalid API key' });
      }
      next();
    });

    app.post('/v1/checkout-sessions', this.once((req) => {
      const { pricing, reference, success_url, cancel_url, metadata } = req.body;
      const id = `cs_${randomUUID().slice(0, 16)}`;
      const checkout: Checkout = {
        id, reference, amount: pricing.amount, currency: pricing.currency, status: 'open', chargeId: null,
        successUrl: success_url, cancelUrl: cancel_url, title: metadata?.title ?? 'Your order',
        createdAt: new Date(), expiresAt: new Date(Date.now() + 60 * 60_000),
      };
      this.checkouts.set(id, checkout);
      return this.checkoutBody(checkout);
    }));
    app.get('/v1/checkout-sessions/:id', (req, res) => {
      const checkout = this.checkouts.get(req.params.id);
      if (!checkout) return void res.status(404).json({ detail: 'Checkout not found' });
      res.json(this.checkoutBody(checkout));
    });
    app.post('/v1/refunds', this.once((req) => {
      const { charge_id, reference } = req.body;
      const refund = { id: `re_${randomUUID().slice(0, 12)}`, charge_id, reference, status: 'processing' };
      setTimeout(() => {
        void this.bachsEvent('refund.paid', { refund_id: refund.id, charge_id, reference, status: 'completed' });
      }, 50);
      return refund;
    }));
    app.get('/v1/reference/banks', (_req, res) => {
      res.json({
        country: 'NG',
        banks: [
          { name: 'Access Bank', code: '044' },
          { name: 'GTBank', code: '058' },
          { name: 'Kuda', code: '50211' },
          { name: 'Zenith Bank', code: '057' },
        ],
      });
    });
    app.post('/v1/payouts/destinations', this.once((req) => ({
      id: `pd_${req.body.bank_code}${req.body.account_number}`,
      name: 'Bank account', type: 'bank_account', currency: 'NGN', status: 'active', is_usable: true, account_name: 'TEST ACCOUNT',
    })));
    app.post('/v1/payouts', (req, res) => {
      if (this.payoutOutcome === 'refused') return void res.status(400).json({ detail: 'Insufficient balance' });
      return this.once((request) => {
        const { reference, amount, destination } = request.body;
        const payout: FakePayout = {
          id: `po_${randomUUID().slice(0, 12)}`, reference, amount, destination, status: 'processing',
        };
        this.payouts.set(payout.id, payout);
        const body = this.payoutBody(payout);
        if (this.payoutOutcome !== 'pending') setTimeout(() => void this.finishPayout(payout.id), 50);
        return body;
      })(req, res);
    });
    app.get('/v1/payouts', (req, res) => {
      const items = [...this.payouts.values()].filter(({ reference }) => reference === req.query.reference);
      res.json({ total: items.length, items: items.map((payout) => this.payoutBody(payout)) });
    });

    app.get('/pay/:id', (req, res) => {
      const checkout = this.checkouts.get(req.params.id);
      if (!checkout) return void res.status(404).send('No such checkout');
      res.send(checkoutPage(checkout, this.webhooksBlocked));
    });
    app.post('/pay/:id/:action', async (req, res) => {
      const { id, action } = req.params;
      const checkout = this.checkouts.get(id);
      if (!checkout) return void res.status(404).send('No such checkout');
      if (action === 'card' || action === 'bank') await this.payCheckout(id, action);
      if (action === 'expire') await this.expireCheckout(id);
      if (action === 'fail') {
        await this.failCheckout(id);
        return void res.redirect(303, `/pay/${id}?failed=1`);
      }
      res.redirect(303, `${checkout.successUrl}?checkout_id=${id}`);
    });

    app.post(/^\/bot[^/]+(?:\/test)?\/(\w+)$/, (req, res) => this.telegramMethod(req, res));
    app.get('/invoice/:id', (req, res) => {
      const invoice = this.invoices.get(req.params.id);
      if (!invoice) return void res.status(404).json({ error: 'No such invoice' });
      res.json({ title: invoice.title, amount: invoice.amount });
    });
    app.post('/invoice/:id/pay', async (req, res) => {
      const { status, error } = await this.payInvoice(req.params.id, Number(req.body.telegramId));
      res.json({ status, error });
    });
    app.get('/init-data', (req, res) => {
      const { id = '900001', name = 'Ada' } = req.query as Record<string, string>;
      res.json({ initData: this.initData({ id: Number(id), first_name: name }) });
    });

    app.post('/emails', (req, res) => {
      if (this.emailDown) return void res.status(500).json({ message: 'Down' });
      const { to, subject, html } = req.body;
      this.emails.push({ to: to[0], subject, html });
      res.json({ id: randomUUID() });
    });

    app.get('/', (_req, res) => void res.send(inboxPage(this)));
    app.post('/switch', (_req, res) => {
      this.webhooksBlocked = !this.webhooksBlocked;
      res.redirect(303, '/');
    });
    return app;
  }

  private telegramMethod(req: Request, res: Response): void {
    const ok = (result: unknown) => void res.json({ ok: true, result });
    const no = (error_code: number, description: string) => void res.status(error_code).json({ ok: false, error_code, description });
    const body = req.body;
    switch (req.params[0]) {
      case 'createInvoiceLink': {
        if (body.currency !== 'XTR' || body.provider_token !== '') return no(400, 'Bad Request: CURRENCY_INVALID');
        const id = randomUUID().slice(0, 16);
        this.invoices.set(id, { id, title: body.title, payload: body.payload, amount: body.prices[0].amount });
        return ok(`${this.url}/invoice/${id}`);
      }
      case 'answerPreCheckoutQuery':
        this.preCheckouts.get(body.pre_checkout_query_id)?.({ ok: body.ok, error: body.error_message });
        return ok(true);
      case 'refundStarPayment': {
        const charge = this.charges.get(body.telegram_payment_charge_id);
        if (!charge || charge.telegramId !== body.user_id) return no(400, 'Bad Request: CHARGE_NOT_FOUND');
        if (charge.refunded) return no(400, 'Bad Request: CHARGE_ALREADY_REFUNDED');
        charge.refunded = true;
        return ok(true);
      }
      case 'sendMessage':
        if (this.blockedBot.has(body.chat_id)) return no(403, 'Forbidden: bot was blocked by the user');
        this.messages.push({ chatId: body.chat_id, text: body.text });
        return ok({ message_id: this.messages.length });
      default:
        return ok(true);
    }
  }

  /** Same Idempotency-Key, same answer. That's what Bachs does for 24 hours. */
  private once(create: (req: Request) => object) {
    return (req: Request, res: Response): void => {
      const key = req.headers['idempotency-key'] ? `${req.path} ${req.headers['idempotency-key']}` : randomUUID();
      const body = this.answered.get(key) ?? create(req);
      this.answered.set(key, body);
      if (this.dropNextAnswers > 0) {
        this.dropNextAnswers--;
        return void req.socket.destroy();
      }
      res.status(201).json(body);
    };
  }

  async finishPayout(id: string): Promise<void> {
    const payout = this.payouts.get(id);
    if (!payout || payout.status !== 'processing') return;
    const paid = this.payoutOutcome !== 'failed';
    payout.status = paid ? 'completed' : 'failed';
    await this.bachsEvent(paid ? 'payout.paid' : 'payout.failed', {
      withdrawal_id: id, reference: payout.reference, currency: 'NGN', to_amount: payout.amount,
      error: paid ? null : 'Account closed',
    });
  }

  private checkoutBody(checkout: Checkout) {
    const paid = checkout.status === 'completed';
    const now = new Date().toISOString();
    return {
      checkout_id: checkout.id,
      checkout_url: `${this.url}/pay/${checkout.id}`,
      status: checkout.status,
      payment_status: paid ? 'paid' : 'unpaid',
      reference: checkout.reference,
      amount: checkout.amount,
      currency: checkout.currency,
      created_at: checkout.createdAt.toISOString(),
      expires_at: checkout.expiresAt.toISOString(),
      charge: paid
        ? {
            payment_id: checkout.chargeId, status: 'succeeded', amount: checkout.amount,
            currency: checkout.currency, created_at: now, updated_at: now,
          }
        : null,
    };
  }

  private payoutBody(payout: FakePayout) {
    return {
      id: payout.id, status: payout.status, amount: payout.amount, currency: 'NGN', source_currency: 'NGN',
      fee: '50.00', total_debited: payout.amount, reference: payout.reference, failure_reason: null,
    };
  }
}
