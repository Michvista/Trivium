import { Body, Controller, Get, Inject, Patch, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { Auth, CurrentUser } from '../auth/guard.js';
import { ApiError } from '../common/api-error.js';
import { Database, isUniqueViolation } from '../common/database.js';
import { RateLimit } from '../common/rate-limit.js';
import { read } from '../common/validate.js';
import type { Creator, User } from '../generated/client.js';
import { PaymentRefused, PAYMENTS, type Payments } from '../payments/payments.js';
import { Dashboard } from './dashboard.js';

const Profile = z.object({
  displayName: z.string().trim().min(2, 'Use at least 2 characters.').max(60),
  bio: z.string().trim().max(500).default(''),
});
const ProfileUpdate = Profile.extend({ bio: Profile.shape.bio.unwrap() }).partial();
const Account = z.object({
  bankCode: z.string().regex(/^\d{3,6}$/, 'Pick your bank.'),
  accountNumber: z.string().regex(/^\d{10}$/, 'A Nigerian account number has 10 digits.'),
});

const view = (creator: Creator) => ({
  id: creator.id,
  displayName: creator.displayName,
  bio: creator.bio,
  payoutAccount: creator.payoutLabel,
});

@Controller('api/creators')
export class CreatorsController {
  constructor(
    private readonly db: Database,
    private readonly dashboard: Dashboard,
    @Inject(PAYMENTS) private readonly payments: Payments,
  ) {}

  @Post()
  @Auth()
  async start(@CurrentUser() user: User, @Body() body: unknown) {
    if (!user.email) throw new ApiError(409, 'WEB_ACCOUNT_NEEDED', 'Selling is done from an account on the web.');
    const profile = read(Profile, body);
    try {
      const [creator] = await this.db.$transaction([
        this.db.creator.create({ data: { ...profile, userId: user.id } }),
        this.db.user.updateMany({ where: { id: user.id, role: 'BUYER' }, data: { role: 'CREATOR' } }),
      ]);
      return view(creator);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ApiError(409, 'ALREADY_A_CREATOR', 'You already have a creator profile.');
    }
  }

  @Get('me')
  @Auth('CREATOR')
  async me(@CurrentUser() user: User) {
    return view(await this.mine(user));
  }

  @Patch('me')
  @Auth('CREATOR')
  async update(@CurrentUser() user: User, @Body() body: unknown) {
    const { id } = await this.mine(user);
    return view(await this.db.creator.update({ where: { id }, data: read(ProfileUpdate, body) }));
  }

  @Get('me/dashboard')
  @Auth('CREATOR')
  async stats(@CurrentUser() user: User) {
    return this.dashboard.for((await this.mine(user)).id);
  }

  @Get('banks')
  @Auth('CREATOR')
  async banks() {
    return this.payments.banks();
  }

  /** Bachs keeps the account number. We keep its ID and the last four digits. */
  @Put('me/payout-account')
  @Auth('CREATOR')
  @RateLimit(5)
  async payoutAccount(@CurrentUser() user: User, @Body() body: unknown) {
    const account = read(Account, body);
    const { id } = await this.mine(user);
    const bank = (await this.payments.banks()).find(({ code }) => code === account.bankCode);
    if (!bank) throw new ApiError(400, 'UNKNOWN_BANK', 'Pick your bank from the list.');
    try {
      const saved = await this.payments.saveBankAccount(account);
      if (!saved.usable) throw new PaymentRefused('Bachs cannot pay this account.');
      return view(
        await this.db.creator.update({
          where: { id },
          data: {
            payoutDestinationId: saved.id,
            payoutLabel: `${bank.name}, ending ${account.accountNumber.slice(-4)}`,
          },
        }),
      );
    } catch (error) {
      if (!(error instanceof PaymentRefused)) throw error;
      throw new ApiError(400, 'ACCOUNT_REFUSED', `The bank account was refused: ${error.message}`);
    }
  }

  private async mine(user: User): Promise<Creator> {
    const creator = await this.db.creator.findUnique({ where: { userId: user.id } });
    if (!creator) throw new ApiError(404, 'NOT_A_CREATOR', 'Set up your creator profile first.');
    return creator;
  }
}
