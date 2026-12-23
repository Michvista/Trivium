import type { OrderState } from '../generated/client.js';

/** `provider` means only a verified answer from Bachs or Telegram may make this move. */
type Proof = 'any' | 'provider';

const MOVES: Record<OrderState, Partial<Record<OrderState, Proof>>> = {
  PENDING: { PAID: 'provider', EXPIRED: 'any' },
  EXPIRED: { PAID: 'provider' }, // a late payment is still a payment
  PAID: { FULFILLED: 'any', REFUNDED: 'provider' },
  FULFILLED: { REFUNDED: 'provider' },
  REFUNDED: {},
};

export class IllegalTransition extends Error {
  constructor(from: OrderState, to: OrderState) {
    super(`An order cannot go from ${from} to ${to}`);
  }
}

export function assertMove(from: OrderState, to: OrderState, provenByProvider: boolean): void {
  const proof = MOVES[from][to];
  if (!proof || (proof === 'provider' && !provenByProvider)) throw new IllegalTransition(from, to);
}
