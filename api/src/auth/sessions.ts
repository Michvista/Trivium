import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiError } from '../common/api-error.js';
import { Clock } from '../common/clock.js';
import { Database } from '../common/database.js';
import { CONFIG, type Config } from '../config.js';
import type { User } from '../generated/client.js';
import { randomToken, sha256 } from './passwords.js';

const MINUTE = 60_000;
export const ACCESS_MS = 15 * MINUTE;
export const REFRESH_MS = 30 * 24 * 60 * MINUTE;
/** Two tabs waking up together both send the same token. That isn't theft. */
const REUSE_GRACE_MS = 10_000;

export interface Session {
  access: string;
  refresh: string;
}

@Injectable()
export class Sessions {
  constructor(
    private readonly db: Database,
    private readonly jwt: JwtService,
    private readonly clock: Clock,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  start(userId: string): Promise<Session> {
    return this.issue(userId, randomUUID());
  }

  /**
   * Each refresh token works once. If a used one comes back later, somebody
   * has a copy, so every token from that login stops working.
   */
  async rotate(token: string): Promise<Session> {
    const now = this.clock.now();
    const loginAgain = new ApiError(401, 'LOGIN_REQUIRED', 'Log in again.');
    const saved = await this.db.refreshToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!saved || saved.revokedAt || saved.expiresAt <= now) throw loginAgain;

    const { count } = await this.db.refreshToken.updateMany({
      where: { id: saved.id, usedAt: null, revokedAt: null },
      data: { usedAt: now },
    });
    if (count === 0) {
      const { usedAt } = await this.db.refreshToken.findUniqueOrThrow({ where: { id: saved.id } });
      if (!usedAt || now.getTime() - usedAt.getTime() > REUSE_GRACE_MS) {
        await this.revokeFamily(saved.familyId);
        throw loginAgain;
      }
    }
    return this.issue(saved.userId, saved.familyId);
  }

  async end(token: string): Promise<void> {
    const saved = await this.db.refreshToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (saved) await this.revokeFamily(saved.familyId);
  }

  /** For the mini app. It can always get another one from Telegram's initData. */
  short(userId: string): Promise<string> {
    return this.sign(userId, 60 * MINUTE);
  }

  async userFrom(accessToken: string): Promise<User | null> {
    try {
      const { sub } = await this.jwt.verifyAsync<{ sub: string }>(accessToken, {
        secret: this.config.JWT_SECRET,
        algorithms: ['HS256'],
      });
      // Read every time, so a changed role counts immediately.
      return await this.db.user.findUnique({ where: { id: sub } });
    } catch {
      return null;
    }
  }

  private async issue(userId: string, familyId: string): Promise<Session> {
    const refresh = randomToken();
    await this.db.refreshToken.create({
      data: {
        userId,
        familyId,
        tokenHash: sha256(refresh),
        expiresAt: new Date(this.clock.now().getTime() + REFRESH_MS),
      },
    });
    return { access: await this.sign(userId, ACCESS_MS), refresh };
  }

  private sign(userId: string, lifetimeMs: number): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId },
      { secret: this.config.JWT_SECRET, algorithm: 'HS256', expiresIn: lifetimeMs / 1000 },
    );
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.db.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: this.clock.now() },
    });
  }
}
