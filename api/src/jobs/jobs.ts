import { Injectable, Logger } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { Database } from '../common/database.js';
import type { Prisma } from '../generated/client.js';
import { Notifications } from '../notifications/notifications.js';
import { Orders } from '../orders/orders.js';
import type { Topic, Topics } from './outbox.js';

export const ATTEMPTS: Record<Topic, number> = { fulfil: 8, notify: 3 };

export interface OutboxJob {
  /** The same outbox row always gets the same job ID, so the queue drops repeats. */
  id: string;
  topic: Topic;
  payload: Prisma.JsonValue;
}

/** What the worker does. Knows nothing about Redis, so tests can run it directly. */
@Injectable()
export class Jobs {
  private readonly log = new Logger('Jobs');

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly orders: Orders,
    private readonly notifications: Notifications,
  ) {}

  /** Has to be safe to run twice. Queues deliver at least once. */
  async run(topic: Topic, payload: unknown): Promise<void> {
    if (topic === 'fulfil') return this.orders.fulfil((payload as Topics['fulfil']).orderId);
    return this.notifications.send(payload as Topics['notify']);
  }

  /**
   * Hands waiting outbox rows to the queue, then marks them. A crash in between
   * hands them over again, which is harmless. The other order would lose them.
   */
  async relay(add: (job: OutboxJob) => Promise<void>): Promise<number> {
    const rows = await this.db.outbox.findMany({ where: { sentAt: null }, orderBy: { id: 'asc' }, take: 100 });
    for (const row of rows) {
      await add({ id: `outbox-${row.id}`, topic: row.topic as Topic, payload: row.payload });
      await this.db.outbox.update({ where: { id: row.id }, data: { sentAt: this.clock.now() } });
    }
    return rows.length;
  }

  /** Out of retries. Kept in Postgres where an admin can see it and send it again. */
  async gaveUp(topic: Topic, payload: unknown, error: string): Promise<void> {
    this.log.error(`Gave up on ${topic} ${JSON.stringify(payload)}: ${error}`);
    await this.db.failedJob.create({
      data: { topic, payload: payload as Prisma.InputJsonObject, error: error.slice(0, 1000), failedAt: this.clock.now() },
    });
  }
}
