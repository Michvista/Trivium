import { Injectable } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { Database, type Tx } from '../common/database.js';
import type { Order, Payout, Provider } from '../generated/client.js';
import { Money, splitSale } from '../money/money.js';

export const HOLD_MS = 7 * 24 * 60 * 60 * 1000;

const owedBy = (provider: Provider) => `provider:${provider.toLowerCase()}`;
const owedTo = (creatorId: string) => `creator:${creatorId}`;
const payingOut = (creatorId: string) => `paying_out:${creatorId}`;

interface Line {
  account: string;
  money: Money;
  availableAt?: Date;
}
const debit = (account: string, money: Money, availableAt?: Date): Line => ({ account, money, availableAt });
const credit = (account: string, money: Money, availableAt?: Date): Line => ({
  account,
  money: Money.of(-money.minor, money.currency),
  availableAt,
});

/**
 * Entries are only added. Every transaction has a unique key, so posting the
 * same sale twice is impossible, and the database refuses one that doesn't
 * balance. Balances are always added up from entries.
 */
@Injectable()
export class Ledger {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async sale(tx: Tx, order: Order): Promise<void> {
    const price = Money.of(order.priceMinor, order.currency);
    const { fee, creator } = splitSale(price);
    const releasedAt = new Date(this.clock.now().getTime() + HOLD_MS);
    await this.post(tx, `sale:${order.id}`, [
      debit(owedBy(order.provider), price),
      credit(owedTo(order.creatorId), creator, releasedAt),
      credit('revenue', fee),
    ]);
  }

  /** The provider keeps this out of what it owes us. We pay it, not the creator. */
  async providerFee(tx: Tx, order: Order, feeMinor: bigint): Promise<void> {
    if (feeMinor === 0n) return;
    const fee = Money.of(feeMinor, order.currency);
    await this.post(tx, `provider-fee:${order.id}`, [debit('provider_fees', fee), credit(owedBy(order.provider), fee)]);
  }

  /** The exact opposite of the sale, if there was one. */
  async refund(tx: Tx, orderId: string): Promise<void> {
    const sale = await tx.ledgerTransaction.findUnique({
      where: { key: `sale:${orderId}` },
      include: { entries: { orderBy: { id: 'asc' } } },
    });
    if (!sale) return;
    await this.post(
      tx,
      `refund:${orderId}`,
      // Same release date as the sale, so a held sale and its refund cancel out while held.
      sale.entries.map((entry) => credit(entry.account, Money.of(entry.amountMinor, entry.currency), entry.availableAt)),
    );
  }

  /** Moves money out of the creator's balance before Bachs is asked to send it. */
  async reservePayout(tx: Tx, payout: Payout): Promise<void> {
    const amount = Money.of(payout.amountMinor, payout.currency);
    await this.post(tx, `payout:${payout.id}`, [
      debit(owedTo(payout.creatorId), amount),
      credit(payingOut(payout.creatorId), amount),
    ]);
  }

  async finishPayout(tx: Tx, payout: Payout, paid: boolean): Promise<void> {
    const amount = Money.of(payout.amountMinor, payout.currency);
    await this.post(tx, `payout-${paid ? 'paid' : 'returned'}:${payout.id}`, [
      debit(payingOut(payout.creatorId), amount),
      credit(paid ? owedBy('BACHS') : owedTo(payout.creatorId), amount),
    ]);
  }

  /** What a creator is owed, and how much of it has passed the 7-day hold. */
  async creatorBalance(creatorId: string, currency: 'NGN' | 'XTR', tx: Tx = this.db) {
    const sum = async (until?: Date) => {
      const { _sum } = await tx.ledgerEntry.aggregate({
        where: { account: owedTo(creatorId), currency, ...(until ? { availableAt: { lte: until } } : {}) },
        _sum: { amountMinor: true },
      });
      return -(_sum.amountMinor ?? 0n);
    };
    const [owed, released] = [await sum(), await sum(this.clock.now())];
    const payable = released < owed ? released : owed;
    return { owed: Money.of(owed, currency), payable: Money.of(payable > 0n ? payable : 0n, currency) };
  }

  private async post(tx: Tx, key: string, lines: Line[]): Promise<void> {
    const now = this.clock.now();
    await tx.ledgerTransaction.create({
      data: {
        key,
        createdAt: now,
        entries: {
          create: lines.map(({ account, money, availableAt }) => ({
            account,
            currency: money.currency,
            amountMinor: money.minor,
            availableAt: availableAt ?? now,
            createdAt: now,
          })),
        },
      },
    });
  }
}

