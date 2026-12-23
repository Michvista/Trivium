import { Bachs, BachsApiError, BachsConfigError, type PayoutListParams, type PayoutResponse } from '@bachs/sdk';
import type { Config } from '../config.js';
import type { Order, Payout, User } from '../generated/client.js';
import { Money } from '../money/money.js';
import {
  type CheckoutStatus,
  PaymentOutcomeUnknown,
  PaymentRefused,
  type Payments,
  type PayoutResult,
} from './payments.js';

const TIMEOUT_MS = 10_000;
export const refundReference = (orderId: string) => `refund-${orderId}`;

export class BachsPayments implements Payments {
  private readonly bachs: Bachs;
  private readonly baseURL: string;

  constructor(private readonly config: Config) {
    this.baseURL = config.BACHS_BASE_URL ?? 'https://sandbox-api.bachs.io';
    this.bachs = new Bachs({ apiKey: config.BACHS_API_KEY, timeoutMs: TIMEOUT_MS, baseURL: this.baseURL });
  }

  async createCheckout(order: Order, buyer: User): Promise<{ checkoutId: string; url: string }> {
    const created = await this.bachs.checkoutSessions.create(
      {
        pricing: { currency: order.currency, amount: Money.of(order.priceMinor, order.currency).toDecimal() },
        ...(buyer.email ? { customer: { email: buyer.email, name: buyer.name } } : {}),
        reference: order.id,
        metadata: { order_id: order.id, title: order.title },
        success_url: `${this.config.WEB_URL}/orders/${order.id}`,
        cancel_url: `${this.config.WEB_URL}/products/${order.productId}`,
        expires_in_minutes: 60,
      },
      { idempotencyKey: `order-${order.id}` },
    );
    return { checkoutId: created.checkout_id, url: created.checkout_url };
  }

  async checkout(checkoutId: string): Promise<CheckoutStatus> {
    const session = await this.bachs.checkoutSessions.get(checkoutId);
    if (session.payment_status === 'paid') {
      const charge = session.charge as { payment_id?: string; id?: string } | null | undefined;
      return { status: 'paid', chargeId: charge?.payment_id ?? charge?.id ?? null };
    }
    return { status: session.status === 'expired' ? 'expired' : 'open', chargeId: null };
  }

  /** SDK 2.0.0 has no refunds, so this one is a plain request. */
  async refund(order: Order, chargeId: string): Promise<void> {
    const reference = refundReference(order.id);
    const response = await fetch(`${this.baseURL}/v1/refunds`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.config.BACHS_API_KEY}`,
        'content-type': 'application/json',
        'idempotency-key': reference,
      },
      body: JSON.stringify({ charge_id: chargeId, reference }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return;
    const body = (await response.json().catch(() => null)) as { detail?: unknown } | null;
    const message = typeof body?.detail === 'string' ? body.detail : `Bachs answered ${response.status}`;
    throw response.status < 500 ? new PaymentRefused(message) : new PaymentOutcomeUnknown(message);
  }

  async banks(): Promise<{ name: string; code: string }[]> {
    const { banks } = await this.bachs.banks.list({ country: 'NG' });
    return banks.map(({ name, code }) => ({ name, code }));
  }

  async saveBankAccount({ bankCode, accountNumber }: { bankCode: string; accountNumber: string }) {
    try {
      const saved = await this.bachs.payoutDestinations.create({
        type: 'bank_account',
        currency: 'NGN',
        bank_code: bankCode,
        account_number: accountNumber,
      });
      return { id: saved.id, usable: saved.is_usable ?? false, accountName: saved.account_name ?? null };
    } catch (error) {
      if (error instanceof BachsApiError && error.statusCode < 500) throw new PaymentRefused(detail(error));
      throw error;
    }
  }

  async payOut(payout: Payout): Promise<PayoutResult> {
    try {
      const created = await this.bachs.payouts.create(
        {
          destination: payout.destinationId,
          amount: Money.of(payout.amountMinor, payout.currency).toDecimal(),
          reference: payout.id,
        },
        { idempotencyKey: payout.id },
      );
      return toResult(created);
    } catch (error) {
      throw classify(error);
    }
  }

  async findPayout(payoutId: string): Promise<PayoutResult | null> {
    // The API filters by reference; SDK 2.0.0 passes it through but has no type for it yet.
    const page = await this.bachs.payouts.list({ reference: payoutId } as PayoutListParams);
    const match = page.items.find((payout) => payout.reference === payoutId);
    return match ? toResult(match) : null;
  }
}

function toResult(payout: PayoutResponse): PayoutResult {
  const status = payout.status === 'completed' ? 'paid' : payout.status === 'failed' ? 'failed' : 'processing';
  return { id: payout.id, status, failureReason: payout.failure_reason ?? null };
}

/** Only a clear 4xx is a no. These three say nothing about whether the payout exists. */
function classify(error: unknown): PaymentRefused | PaymentOutcomeUnknown {
  if (error instanceof BachsConfigError) return new PaymentRefused(error.message);
  if (error instanceof BachsApiError) {
    const { statusCode } = error;
    const mayExist = [408, 409].includes(statusCode) || /reference already exists/i.test(detail(error));
    if (statusCode < 500 && !mayExist) return new PaymentRefused(detail(error));
  }
  return new PaymentOutcomeUnknown(error instanceof Error ? error.message : String(error));
}

function detail(error: BachsApiError): string {
  const body = error.body as { detail?: unknown } | null;
  return typeof body?.detail === 'string' ? body.detail : error.message;
}
