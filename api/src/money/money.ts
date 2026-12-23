/** XTR is Telegram Stars. There is no such thing as half a Star. */
export type Currency = 'NGN' | 'USD' | 'XTR';

const DECIMALS: Record<Currency, number> = { NGN: 2, USD: 2, XTR: 0 };

/**
 * An amount in the smallest unit with its currency beside it. Arithmetic
 * across currencies throws.
 */
export class Money {
  private constructor(
    readonly minor: bigint,
    readonly currency: Currency,
  ) {}

  static of(minor: bigint, currency: string): Money {
    if (!(currency in DECIMALS)) throw new Error(`Unknown currency: ${currency}`);
    return new Money(minor, currency as Currency);
  }

  /** Reads "29", "29.5" or "29.00". Refuses signs, commas and extra decimals. */
  static parse(decimal: string, currency: string): Money {
    const { currency: known } = Money.of(0n, currency);
    const places = DECIMALS[known];
    const match = /^(\d{1,15})(?:\.(\d{1,2}))?$/.exec(decimal);
    if (!match || (match[2]?.length ?? 0) > places) throw new Error(`Not an amount of ${known}: "${decimal}"`);
    return new Money(BigInt(match[1]! + (match[2] ?? '').padEnd(places, '0')), known);
  }

  plus(other: Money): Money {
    this.mustMatch(other);
    return new Money(this.minor + other.minor, this.currency);
  }

  minus(other: Money): Money {
    this.mustMatch(other);
    return new Money(this.minor - other.minor, this.currency);
  }

  /** The decimal string Bachs expects, such as "5000.00". */
  toDecimal(): string {
    const places = DECIMALS[this.currency];
    const sign = this.minor < 0n ? '-' : '';
    const digits = (this.minor < 0n ? -this.minor : this.minor).toString().padStart(places + 1, '0');
    return places === 0 ? sign + digits : `${sign}${digits.slice(0, -places)}.${digits.slice(-places)}`;
  }

  toJSON(): { amount: string; currency: Currency } {
    return { amount: this.toDecimal(), currency: this.currency };
  }

  private mustMatch(other: Money): void {
    if (other.currency !== this.currency) throw new Error(`Cannot mix ${this.currency} and ${other.currency}`);
  }
}

const PLATFORM_PERCENT = 10n;

/** Rounds our fee down and gives the creator the rest, so no kobo goes missing. */
export function splitSale(price: Money): { fee: Money; creator: Money } {
  const fee = Money.of((price.minor * PLATFORM_PERCENT) / 100n, price.currency);
  return { fee, creator: price.minus(fee) };
}
