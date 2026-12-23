import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  length: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;
const COST = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 2 ** 20 };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 32, COST);
  return `${salt.toString('base64url')}.${hash.toString('base64url')}`;
}

// Checked when the email is unknown, so both answers take the same time.
const NOBODY = hashPassword(randomBytes(16).toString('hex'));

export async function checkPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [salt, hash] = (stored ?? (await NOBODY)).split('.') as [string, string];
  const given = await derive(password, Buffer.from(salt, 'base64url'), 32, COST);
  return timingSafeEqual(given, Buffer.from(hash, 'base64url')) && Boolean(stored);
}

/** For tokens that are already random. Passwords need the slow hash above. */
export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
export const randomToken = (): string => randomBytes(32).toString('base64url');
