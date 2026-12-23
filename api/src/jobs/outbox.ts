import type { Tx } from '../common/database.js';

/** Everything that can be waiting in the outbox. */
export interface Topics {
  fulfil: { orderId: string };
  notify: { template: Template; channel: 'email' | 'telegram'; orderId: string };
}
export type Template = 'order-confirmed' | 'new-sale' | 'refunded';
export type Topic = keyof Topics;

/** Saved with the change that caused it, so one can't exist without the other. */
export async function enqueue<T extends Topic>(tx: Tx, topic: T, payload: Topics[T]): Promise<void> {
  await tx.outbox.create({ data: { topic, payload } });
}
