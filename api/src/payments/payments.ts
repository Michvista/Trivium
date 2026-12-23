import type { Order, Payout, User } from '../generated/client.js';

export interface CheckoutStatus {
  status: 'open' | 'paid' | 'expired';
  chargeId: string | null;
}

export type PayoutResult = { id: string; status: 'processing' | 'paid' | 'failed'; failureReason: string | null };

/** The provider said no. Nothing was created. */
export class PaymentRefused extends Error {}
/** We don't know. Check, never resend. */
export class PaymentOutcomeUnknown extends Error {}

/** What Trivium needs from a payment company. */
export interface Payments {
  /** Safe to repeat: the order ID is the idempotency key. */
  createCheckout(order: Order, buyer: User): Promise<{ checkoutId: string; url: string }>;
  checkout(checkoutId: string): Promise<CheckoutStatus>;
  /** Accepted isn't refunded. The webhook says when it is. */
  refund(order: Order, chargeId: string): Promise<void>;
  banks(): Promise<{ name: string; code: string }[]>;
  saveBankAccount(input: { bankCode: string; accountNumber: string }): Promise<{ id: string; usable: boolean; accountName: string | null }>;
  /** Throws PaymentRefused or PaymentOutcomeUnknown, and nothing else. */
  payOut(payout: Payout): Promise<PayoutResult>;
  findPayout(payoutId: string): Promise<PayoutResult | null>;
}
export const PAYMENTS = Symbol('PAYMENTS');
