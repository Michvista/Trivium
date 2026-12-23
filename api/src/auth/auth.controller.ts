import { randomInt } from 'node:crypto';
import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ApiError } from '../common/api-error.js';
import { Clock } from '../common/clock.js';
import { Database, isUniqueViolation } from '../common/database.js';
import { RateLimit } from '../common/rate-limit.js';
import { read } from '../common/validate.js';
import { CONFIG, type Config } from '../config.js';
import type { User } from '../generated/client.js';
import { Auth, CurrentUser, readCookie } from './guard.js';
import { checkPassword, hashPassword, sha256 } from './passwords.js';
import { ACCESS_MS, REFRESH_MS, type Session, Sessions } from './sessions.js';
import { readInitData } from './telegram-init-data.js';

const email = z.email('Enter a valid email address.').max(254).transform((value) => value.toLowerCase());
const Register = z.object({
  email,
  password: z.string().min(10, 'Use at least 10 characters.').max(200),
  name: z.string().trim().min(1, 'Enter your name.').max(80),
});
const Login = z.object({ email, password: z.string().max(200) });
const InitData = z.object({ initData: z.string().max(4096) });
const Code = z.object({ code: z.string().regex(/^\d{8}$/, 'The code is 8 digits.') });
const LINK_CODE_MS = 10 * 60_000;

const publicUser = (user: User) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  telegramLinked: user.telegramId !== null,
});

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly db: Database,
    private readonly sessions: Sessions,
    private readonly clock: Clock,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  @Post('register')
  @RateLimit(10)
  async register(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const { password, ...input } = read(Register, body);
    const passwordHash = await hashPassword(password);
    try {
      const user = await this.db.user.create({ data: { ...input, passwordHash } });
      this.setCookies(response, await this.sessions.start(user.id));
      return publicUser(user);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ApiError(409, 'EMAIL_TAKEN', 'There is already an account with this email. Log in instead.');
    }
  }

  @Post('login')
  @HttpCode(200)
  @RateLimit(10)
  async login(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const { email, password } = read(Login, body);
    const user = await this.db.user.findUnique({ where: { email } });
    if (!(await checkPassword(password, user?.passwordHash)) || !user) {
      throw new ApiError(401, 'WRONG_LOGIN', "That email and password don't match.");
    }
    this.setCookies(response, await this.sessions.start(user.id));
    return publicUser(user);
  }

  @Post('refresh')
  @HttpCode(204)
  @RateLimit(60)
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    try {
      this.setCookies(response, await this.sessions.rotate(readCookie(request, 'refresh') ?? ''));
    } catch (error) {
      this.clearCookies(response);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    await this.sessions.end(readCookie(request, 'refresh') ?? '');
    this.clearCookies(response);
  }

  @Get('me')
  @Auth()
  me(@CurrentUser() user: User) {
    return publicUser(user);
  }

  /** Mini app login. Trusts the signed initData, never initDataUnsafe. */
  @Post('telegram')
  @HttpCode(200)
  @RateLimit(30)
  async telegram(@Body() body: unknown) {
    const { initData } = read(InitData, body);
    const person = readInitData(initData, this.config.TELEGRAM_BOT_TOKEN, this.clock.now());
    if (!person) throw new ApiError(401, 'BAD_INIT_DATA', 'Close the app and open it again from Telegram.');
    const telegramId = BigInt(person.id);
    const user = await this.db.user.upsert({
      where: { telegramId },
      create: { telegramId, name: person.first_name.slice(0, 80) },
      update: {},
    });
    return { token: await this.sessions.short(user.id), user: publicUser(user) };
  }

  /** Step 1 of linking, on the web: proves you own the web account. */
  @Post('link-code')
  @Auth()
  @RateLimit(5)
  async linkCode(@CurrentUser() user: User) {
    if (user.telegramId) throw new ApiError(409, 'ALREADY_LINKED', 'Telegram is already linked.');
    const code = String(randomInt(10 ** 8)).padStart(8, '0');
    const expiresAt = new Date(this.clock.now().getTime() + LINK_CODE_MS);
    await this.db.$transaction([
      this.db.linkCode.deleteMany({ where: { userId: user.id } }),
      this.db.linkCode.create({ data: { codeHash: sha256(code), userId: user.id, expiresAt } }),
    ]);
    return { code, expiresAt };
  }

  /**
   * Step 2, in the mini app: proves you own the Telegram account. Purchases
   * made in Telegram move to the web account.
   */
  @Post('link')
  @HttpCode(200)
  @Auth()
  @RateLimit(5)
  async link(@CurrentUser() telegramUser: User, @Body() body: unknown) {
    const { code } = read(Code, body);
    const { telegramId } = telegramUser;
    if (!telegramId || telegramUser.email) {
      throw new ApiError(409, 'CANNOT_LINK', 'Open the app inside Telegram, with an account that is not linked yet.');
    }
    return this.db.$transaction(async (tx) => {
      // DELETE ... RETURNING, so two tries with one code can't both succeed.
      const [used] = await tx.$queryRaw<{ user_id: string; expires_at: Date }[]>`
        DELETE FROM link_codes WHERE code_hash = ${sha256(code)} RETURNING user_id, expires_at`;
      if (!used || used.expires_at <= this.clock.now()) {
        throw new ApiError(400, 'WRONG_CODE', 'That code is wrong or has expired. Make a new one on the web.');
      }
      const moved = { from: telegramUser.id, to: used.user_id };
      await tx.order.updateMany({ where: { buyerId: moved.from }, data: { buyerId: moved.to } });
      await tx.entitlement.updateMany({ where: { userId: moved.from }, data: { userId: moved.to } });
      await tx.download.updateMany({ where: { userId: moved.from }, data: { userId: moved.to } });
      await tx.user.update({ where: { id: moved.from }, data: { telegramId: null } });
      const user = await tx.user.update({ where: { id: moved.to }, data: { telegramId } });
      return { token: await this.sessions.short(user.id), user: publicUser(user) };
    });
  }

  private setCookies(response: Response, session: Session): void {
    const options = { httpOnly: true, sameSite: 'lax', secure: this.config.WEB_URL.startsWith('https'), path: '/' } as const;
    response.cookie('access', session.access, { ...options, maxAge: ACCESS_MS });
    response.cookie('refresh', session.refresh, { ...options, maxAge: REFRESH_MS });
  }

  private clearCookies(response: Response): void {
    response.clearCookie('access', { path: '/' });
    response.clearCookie('refresh', { path: '/' });
  }
}
