import { z } from 'zod';

const url = z.url().transform((value) => value.replace(/\/$/, ''));

const schema = z
  .object({
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().default('redis://localhost:6379'),
    PORT: z.coerce.number().int().positive().default(4000),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    NODE_ENV: z.string().default('development'),
    JWT_SECRET: z.string().min(32),
    /** Where buyers browse. Emails and Bachs redirects point here. */
    WEB_URL: url,
    /** Where this API is reached from outside. */
    API_URL: url,

    BACHS_API_KEY: z.string().startsWith('sk_sandbox_', 'must be a sandbox key. Version 1 never uses live keys'),
    BACHS_WEBHOOK_SECRET: z.string().min(1),
    /** Only for the local fake. Leave it unset for the real sandbox. */
    BACHS_BASE_URL: url.optional(),

    TELEGRAM_BOT_TOKEN: z.string().min(1),
    TELEGRAM_WEBHOOK_SECRET: z.string().regex(/^[\w-]{16,256}$/, 'needs 16 to 256 letters, digits, _ or -'),
    TELEGRAM_API_URL: url.default('https://api.telegram.org'),
    /** Telegram's test servers. Stars are free there. */
    TELEGRAM_TEST_ENV: z.stringbool().default(false),
    /** The t.me link that opens the mini app. */
    TELEGRAM_APP_URL: url.default('https://t.me'),

    /** Without a key, emails are written to the log instead of sent. */
    RESEND_API_KEY: z.string().optional(),
    RESEND_API_URL: url.default('https://api.resend.com'),
    EMAIL_FROM: z.string().default('Trivium <hello@trivium.example>'),

    /** Any S3-compatible storage. Without a bucket, files go to STORAGE_DIR. */
    S3_BUCKET: z.string().optional(),
    S3_ENDPOINT: url.optional(),
    S3_REGION: z.string().default('auto'),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    STORAGE_DIR: z.string().default('.storage'),
  })
  .superRefine((env, ctx) => {
    if (env.S3_BUCKET && !(env.S3_ENDPOINT && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY)) {
      ctx.addIssue({
        code: 'custom',
        path: ['S3_BUCKET'],
        message: 'also needs S3_ENDPOINT, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY',
      });
    }
  });

export type Config = z.infer<typeof schema>;
export const CONFIG = Symbol('CONFIG');

export function loadConfig(env: Record<string, string | undefined>): Config {
  // An empty value in a .env file means "not set".
  const present = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const parsed = schema.safeParse(present);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Trivium cannot start. Fix these settings:\n${problems.join('\n')}`);
}
