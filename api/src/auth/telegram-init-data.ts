import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const TelegramUser = z.object({ id: z.number().int().positive(), first_name: z.string().min(1) });
export type TelegramUser = z.infer<typeof TelegramUser>;

const MAX_AGE_SECONDS = 60 * 60;

/** Signs the fields the way Telegram does. Also used by the local fake. */
export function signInitData(fields: URLSearchParams, botToken: string): string {
  const lines = [...fields]
    .filter(([key]) => key !== 'hash')
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n');
  // The bot token is the message here and "WebAppData" is the key, not the reverse.
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  return createHmac('sha256', secret).update(lines).digest('hex');
}

/** Returns who Telegram says this is, or null if Telegram didn't say it recently. */
export function readInitData(initData: string, botToken: string, now: Date): TelegramUser | null {
  const fields = new URLSearchParams(initData);
  const hash = fields.get('hash') ?? '';
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  const expected = Buffer.from(signInitData(fields, botToken), 'hex');
  if (!timingSafeEqual(expected, Buffer.from(hash, 'hex'))) return null;

  const age = now.getTime() / 1000 - Number(fields.get('auth_date'));
  if (!(age > -60 && age < MAX_AGE_SECONDS)) return null;
  try {
    return TelegramUser.parse(JSON.parse(fields.get('user') ?? ''));
  } catch {
    return null;
  }
}
