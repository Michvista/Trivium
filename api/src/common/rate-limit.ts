import { type CanActivate, type ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ApiError } from './api-error.js';

const PER_MINUTE = 'rate-limit:per-minute';
export const RateLimit = (perMinute: number) => SetMetadata(PER_MINUTE, perMinute);

/**
 * Counts requests per visitor per minute, in memory. With several API processes
 * each one counts for itself, so the real limit is higher. Good enough for logins.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private window = 0;
  private counts = new Map<string, number>();

  constructor(private readonly reflector: Reflector) {}

  reset(): void {
    this.counts.clear();
  }

  canActivate(context: ExecutionContext): boolean {
    const limit = this.reflector.get<number | undefined>(PER_MINUTE, context.getHandler());
    if (limit === undefined) return true;

    const window = Math.floor(Date.now() / 60_000);
    if (window !== this.window) {
      this.window = window;
      this.counts = new Map();
    }
    const visitor = context.switchToHttp().getRequest<Request>().ip ?? 'unknown';
    const key = `${context.getClass().name}.${context.getHandler().name}:${visitor}`;
    const count = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, count);
    if (count > limit) {
      throw new ApiError(429, 'SLOW_DOWN', 'Too many requests. Wait a minute and try again.');
    }
    return true;
  }
}
