import { Injectable, Logger } from '@nestjs/common';
import { Database, isUniqueViolation, type Tx } from '../common/database.js';
import type { Prisma, Provider } from '../generated/client.js';

/** applied: it changed something. The others are kept for the record. */
export type Outcome = 'applied' | 'ignored' | 'unmatched' | 'flagged';

/**
 * Saves a verified event and acts on it in one transaction. A repeat stops at
 * the primary key. If anything fails nothing is saved, so the provider sends it
 * again and it starts clean.
 */
@Injectable()
export class Inbox {
  private readonly log = new Logger('Inbox');

  constructor(private readonly db: Database) {}

  async once(
    event: { provider: Provider; id: string; type: string; payload: unknown },
    apply: (tx: Tx) => Promise<Outcome>,
  ): Promise<Outcome | 'duplicate'> {
    const key = { provider: event.provider, id: event.id };
    try {
      const outcome = await this.db.$transaction(async (tx) => {
        await tx.providerEvent.create({
          data: { ...key, type: event.type, payload: event.payload as Prisma.InputJsonObject, outcome: 'ignored' },
        });
        const outcome = await apply(tx);
        await tx.providerEvent.update({ where: { provider_id: key }, data: { outcome } });
        return outcome;
      });
      this.log.log(`${event.provider} ${event.type} ${event.id}: ${outcome}`);
      return outcome;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      if (!(await this.db.providerEvent.findUnique({ where: { provider_id: key } }))) throw error;
      return 'duplicate';
    }
  }
}
