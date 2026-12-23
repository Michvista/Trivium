import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { Clock } from '../common/clock.js';
import { Database, isUniqueViolation, type Tx } from '../common/database.js';
import type { Payout } from '../generated/client.js';
import { Ledger } from '../ledger/ledger.js';
import type { Outcome } from '../payments/inbox.js';
import { PaymentRefused, PAYMENTS, type Payments, type PayoutResult } from '../payments/payments.js';

const MINIMUM_MINOR = 100_000n; // ₦1,000
const FINAL = ['PAID', 'FAILED'];

/** Naira only. Stars are paid out by hand in version 1. */
@Injectable()
export class Payouts {
  private readonly log = new Logger('Payouts');

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly ledger: Ledger,
    @Inject(PAYMENTS) private readonly payments: Payments,
  ) {}

  /** Once a day: pay every creator what has passed its 7-day hold. */
  async runDaily(): Promise<void> {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(this.clock.now());
    const creators = await this.db.creator.findMany({
      where: { payoutDestinationId: { not: null } },
      select: { id: true },
    });
    for (const { id } of creators) {
      try {
        const payout = await this.reserve(id, day);
        if (payout) await this.send(payout);
      } catch (error) {
        // One creator's problem must not stop everyone else's money.
        this.log.error(`Payout for creator ${id} failed: ${error}`);
      }
    }
  }

  /** Sets the money aside. Two runs on the same day can't both do it. */
  private async reserve(creatorId: string, day: string): Promise<Payout | null> {
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM creators WHERE id = ${creatorId}::uuid FOR UPDATE`;
        const { payoutDestinationId } = await tx.creator.findUniqueOrThrow({ where: { id: creatorId } });
        const { payable } = await this.ledger.creatorBalance(creatorId, 'NGN', tx);
        if (!payoutDestinationId || payable.minor < MINIMUM_MINOR) return null;
        const payout = await tx.payout.create({
          data: {
            creatorId,
            day,
            amountMinor: payable.minor,
            currency: payable.currency,
            destinationId: payoutDestinationId,
            createdAt: this.clock.now(),
          },
        });
        await this.ledger.reservePayout(tx, payout);
        return payout;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return null;
      throw error;
    }
  }

  /** Calls Bachs at most once per payout. `sent` is saved before the call, not after. */
  private async send(payout: Payout): Promise<void> {
    const { count } = await this.db.payout.updateMany({
      where: { id: payout.id, state: 'RESERVED', sent: false },
      data: { sent: true },
    });
    if (count === 0) return;
    let result: PayoutResult;
    try {
      result = await this.payments.payOut(payout);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.log.warn(`Payout ${payout.id}: ${message}`);
      if (error instanceof PaymentRefused) {
        await this.db.$transaction((tx) => this.finish(tx, payout.id, false, message));
      } else {
        await this.db.payout.updateMany({ where: { id: payout.id, state: 'RESERVED' }, data: { state: 'UNKNOWN' } });
      }
      return;
    }
    await this.db.$transaction((tx) => this.apply(tx, payout.id, result));
  }

  /** Runs with the 10-minute check. Finishes what a crash or a lost webhook left behind. */
  async reconcile(): Promise<void> {
    const old = new Date(this.clock.now().getTime() - 5 * 60_000);
    const open = await this.db.payout.findMany({
      where: { state: { in: ['RESERVED', 'UNKNOWN', 'PROCESSING'] }, createdAt: { lt: old } },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    for (const payout of open) {
      try {
        if (!payout.sent) {
          await this.send(payout); // we never asked, so this is the first time
          continue;
        }
        const found = await this.payments.findPayout(payout.id);
        if (found) await this.db.$transaction((tx) => this.apply(tx, payout.id, found));
        else this.log.warn(`Payout ${payout.id} is still not at Bachs. Checking again later, not resending.`);
      } catch (error) {
        this.log.warn(`Could not check payout ${payout.id}: ${error}`);
      }
    }
  }

  /** What Bachs says, from our own request, a webhook or a check. Safe to repeat. */
  async apply(tx: Tx, reference: string | null | undefined, result: PayoutResult): Promise<Outcome> {
    if (!z.uuid().safeParse(reference).success) return 'unmatched';
    const payout = await this.lock(tx, reference!);
    if (!payout) return 'unmatched';
    if (FINAL.includes(payout.state)) {
      const said = result.status === 'processing' ? payout.state : result.status.toUpperCase();
      if (said === payout.state) return 'ignored';
      this.log.error(`Payout ${payout.id} is ${payout.state} but Bachs now says ${result.status}. A person has to look.`);
      return 'flagged';
    }
    await tx.payout.update({ where: { id: payout.id }, data: { providerPayoutId: result.id, state: 'PROCESSING' } });
    if (result.status !== 'processing') {
      await this.finish(tx, payout.id, result.status === 'paid', result.failureReason);
    }
    return 'applied';
  }

  private async finish(tx: Tx, id: string, paid: boolean, failureReason: string | null): Promise<void> {
    const payout = (await this.lock(tx, id))!;
    if (FINAL.includes(payout.state)) return;
    await this.ledger.finishPayout(tx, payout, paid);
    await tx.payout.update({
      where: { id },
      data: { state: paid ? 'PAID' : 'FAILED', failureReason: paid ? null : failureReason, finishedAt: this.clock.now() },
    });
  }

  private async lock(tx: Tx, id: string): Promise<Payout | null> {
    await tx.$queryRaw`SELECT id FROM payouts WHERE id = ${id}::uuid FOR UPDATE`;
    return tx.payout.findUnique({ where: { id } });
  }
}
