import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { Sessions } from '../src/auth/sessions.js';
import { Clock } from '../src/common/clock.js';
import { Database } from '../src/common/database.js';
import { RateLimitGuard } from '../src/common/rate-limit.js';
import { type Config, loadConfig } from '../src/config.js';
import { FakeWorld } from '../src/fakes/world.js';
import type { Prisma, User } from '../src/generated/client.js';
import { ATTEMPTS, Jobs, type OutboxJob } from '../src/jobs/jobs.js';
import { Reconcile } from '../src/jobs/reconcile.js';
import { Payouts } from '../src/payouts/payouts.js';
import { plain } from '../src/products/search-text.js';
import { STORAGE, type Storage } from '../src/storage/storage.js';

export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
export const PDF = Buffer.from('%PDF-1.7 the paid file');

const TEMPLATE = new URL(process.env.TEST_DATABASE_URL!);

async function admin(run: (client: pg.Client) => Promise<unknown>): Promise<void> {
  const client = new pg.Client({ connectionString: new URL('/postgres', TEMPLATE).href });
  await client.connect();
  await run(client).finally(() => client.end());
}

/** Each test file gets its own copy of the migrated database, so files can run together. */
async function copyDatabase(): Promise<string> {
  const name = `trivium_test_${randomUUID().slice(0, 8)}`;
  await admin((client) => client.query(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE.pathname.slice(1)}`));
  return new URL(`/${name}`, TEMPLATE).href;
}

/** The real app against the local fakes, over real HTTP. */
export class Harness {
  private constructor(
    readonly app: NestExpressApplication,
    readonly world: FakeWorld,
    readonly config: Config,
    private readonly files: string,
  ) {}

  static async start(): Promise<Harness> {
    const secrets = { bachs: 'whsec_test', bot: '1234:test-token', telegram: 'telegram-secret-123' };
    const world = new FakeWorld({
      apiUrl: '',
      bachsWebhookSecret: secrets.bachs,
      telegramBotToken: secrets.bot,
      telegramWebhookSecret: secrets.telegram,
    });
    const url = await world.start();
    const databaseUrl = await copyDatabase();
    const files = await mkdtemp(join(tmpdir(), 'trivium-'));
    const config = loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: databaseUrl,
      JWT_SECRET: 'test-secret-test-secret-test-secret',
      WEB_URL: 'http://localhost:3000',
      API_URL: 'http://localhost:4000',
      BACHS_API_KEY: 'sk_sandbox_test',
      BACHS_WEBHOOK_SECRET: secrets.bachs,
      BACHS_BASE_URL: url,
      TELEGRAM_BOT_TOKEN: secrets.bot,
      TELEGRAM_WEBHOOK_SECRET: secrets.telegram,
      TELEGRAM_API_URL: url,
      RESEND_API_KEY: 're_test',
      RESEND_API_URL: url,
      STORAGE_DIR: files,
    });
    const app = await createApp(config);
    await app.listen(0);
    world.apiUrl = `http://localhost:${(app.getHttpServer().address() as AddressInfo).port}`;
    return new Harness(app, world, config, files);
  }

  async stop(): Promise<void> {
    await this.app.close();
    await this.world.stop();
    await rm(this.files, { recursive: true });
    await admin((client) => client.query(`DROP DATABASE ${new URL(this.config.DATABASE_URL).pathname.slice(1)}`));
  }

  get db() {
    return this.app.get(Database);
  }
  get http() {
    return request(this.app.getHttpServer());
  }

  async reset(): Promise<void> {
    await this.db.$executeRawUnsafe(
      `TRUNCATE users, creators, products, orders, payments, provider_events, entitlements, downloads, outbox,
       failed_jobs, ledger_transactions, ledger_entries, payouts RESTART IDENTITY CASCADE`,
    );
    this.world.reset();
    this.travel(0);
    this.app.get(RateLimitGuard).reset();
  }

  /** Moves the server's clock forward. */
  travel(ms: number): void {
    this.app.get(Clock).now = () => new Date(Date.now() + ms);
  }

  async user(data: Partial<Prisma.UserCreateInput> = {}): Promise<User> {
    return this.db.user.create({ data: { name: 'Ada Obi', email: `${randomUUID()}@example.com`, ...data } });
  }

  /** Somebody who opened the mini app. */
  telegramUser(telegramId = 900001): Promise<User> {
    return this.user({ email: null, telegramId: BigInt(telegramId) });
  }

  /** Logged-in requests. */
  as(user: User) {
    const token = this.app.get(Sessions).short(user.id);
    const send = async (method: 'get' | 'post' | 'patch' | 'put', path: string, body?: object, headers: Record<string, string> = {}) =>
      this.http[method](path).set({ Authorization: `Bearer ${await token}`, ...headers }).send(body);
    return {
      get: (path: string) => send('get', path),
      post: (path: string, body?: object, headers?: Record<string, string>) => send('post', path, body, headers),
      patch: (path: string, body?: object) => send('patch', path, body),
      put: (path: string, body?: object) => send('put', path, body),
      buy: (productId: string, payWith = 'bachs', key: string = randomUUID()) =>
        send('post', '/api/orders', { productId, payWith }, { 'Idempotency-Key': key }),
    };
  }

  async creator(displayName = 'Mama Tolu') {
    const user = await this.user({ name: displayName, role: 'CREATOR' });
    const creator = await this.db.creator.create({ data: { userId: user.id, displayName } });
    return { user, creator };
  }

  /** A published product with a real file behind it. */
  async product(creatorId: string, data: Partial<Prisma.ProductUncheckedCreateInput> = {}) {
    const input = {
      creatorId, category: 'EBOOK' as const, title: 'Lagos street food', description: 'Fifty stalls worth crossing town for.',
      priceMinor: 500_000n, priceStars: 250, status: 'PUBLISHED' as const, ...data,
    };
    const product = await this.db.product.create({
      data: { ...input, searchText: plain(`${input.title} ${input.description}`) },
    });
    const storageKey = `file/${product.id}/one`;
    await this.app.get<Storage>(STORAGE).write(storageKey, PDF, 'application/pdf');
    await this.db.productFile.create({
      data: {
        productId: product.id, kind: 'file', storageKey, filename: 'book.pdf', contentType: 'application/pdf',
        sizeBytes: PDF.length, readyAt: new Date(),
      },
    });
    return product;
  }

  /** The worker without Redis: same retries, no waiting. */
  async work(): Promise<void> {
    const jobs = this.app.get(Jobs);
    const queue: OutboxJob[] = [];
    while ((await jobs.relay(async (job) => void queue.push(job))) > 0 || queue.length > 0) {
      for (const { topic, payload } of queue.splice(0)) {
        for (let attempt = 1; ; attempt++) {
          try {
            await jobs.run(topic, payload);
            break;
          } catch (error) {
            if (attempt < ATTEMPTS[topic]) continue;
            await jobs.gaveUp(topic, payload, String(error));
            break;
          }
        }
      }
    }
  }

  reconcile(): Promise<void> {
    return this.app.get(Reconcile).run();
  }
  payouts(): Promise<void> {
    return this.app.get(Payouts).runDaily();
  }

  /** Orders, pays by card and lets the worker finish. Returns the order ID. */
  async purchase(buyer: User, productId: string): Promise<string> {
    const { body } = await this.as(buyer).buy(productId);
    await this.world.payCheckout(body.payUrl.split('/').at(-1));
    await this.work();
    return body.id;
  }

  order(id: string) {
    return this.db.order.findUniqueOrThrow({
      where: { id },
      include: { events: { orderBy: { id: 'asc' } }, payments: true, entitlement: true },
    });
  }

  /** Total per account, plus a check that every currency sums to zero. */
  async books(): Promise<Record<string, bigint>> {
    const rows = await this.db.ledgerEntry.groupBy({ by: ['account', 'currency'], _sum: { amountMinor: true } });
    const totals = new Map<string, bigint>();
    for (const row of rows) totals.set(row.currency, (totals.get(row.currency) ?? 0n) + row._sum.amountMinor!);
    for (const [currency, total] of totals) if (total !== 0n) throw new Error(`${currency} is out by ${total}`);
    return Object.fromEntries(rows.map((row) => [`${row.account.split(':').slice(0, row.account.startsWith('provider:') ? 2 : 1).join(':')} ${row.currency}`, row._sum.amountMinor!]));
  }

  async graphql(query: string, variables: object = {}) {
    return (await this.http.post('/api/graphql').send({ query, variables })).body;
  }
}

/** Waits for something the fakes do a moment later. */
export async function until(check: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('It never happened');
}
