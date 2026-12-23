import 'reflect-metadata';
import { randomBytes, randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { hashPassword } from '../auth/passwords.js';
import { Clock } from '../common/clock.js';
import { Database } from '../common/database.js';
import { loadConfig } from '../config.js';
import { CoreModule } from '../core.module.js';
import type { Category, Prisma } from '../generated/client.js';
import { Orders } from '../orders/orders.js';
import { plain } from '../products/search-text.js';
import { STORAGE, type Storage } from '../storage/storage.js';
import { onePagePdf } from './seed/pdf.js';
import { KITCHENS } from './seed/recipes.js';
import { CREATORS, SHELVES } from './seed/shelves.js';

/**
 * Fills an empty database with 200 products, three accounts to log in with and
 * a month of sales. It never touches a database that already has products.
 */
const app = await NestFactory.createApplicationContext(CoreModule.with(loadConfig(process.env)), { logger: ['error'] });
const db = app.get(Database);
const clock = app.get(Clock);
const orders = app.get(Orders);
const storage = app.get<Storage>(STORAGE);

if ((await db.product.count()) > 0) {
  console.log('There are already products here. Nothing was changed.');
  await app.close();
  process.exit(0);
}

const DAY = 24 * 60 * 60_000;
const start = Date.now();
const password = process.env.SEED_PASSWORD ?? randomBytes(9).toString('base64url');
const passwordHash = await hashPassword(password);
const account = (email: string, name: string, role: 'BUYER' | 'CREATOR' | 'ADMIN') =>
  db.user.create({ data: { email: `${email}@trivium.example`, name, role, passwordHash } });

await account('admin', 'Admin', 'ADMIN');
await account('buyer', 'Ada Obi', 'BUYER');
const creators: string[] = [];
for (const [i, [displayName, bio]] of CREATORS.entries()) {
  const user = await account(i === 0 ? 'creator' : `creator${i + 1}`, displayName, 'CREATOR');
  creators.push((await db.creator.create({ data: { userId: user.id, displayName, bio } })).id);
}

type NewProduct = Prisma.ProductUncheckedCreateInput & { recipe?: Prisma.RecipeDetailsCreateNestedOneWithoutProductInput };
const products: NewProduct[] = [];
const stars = (naira: number) => Math.max(25, Math.round(naira / 20 / 5) * 5);
const common = (title: string, description: string, naira: number, tags: string[], cuisine = '') => ({
  id: randomUUID(),
  title,
  description,
  priceMinor: BigInt(naira) * 100n,
  priceStars: stars(naira),
  tags,
  status: 'PUBLISHED' as const,
  searchText: plain([title, tags.join(' '), cuisine, description].join(' ')),
});

for (const [k, kitchen] of KITCHENS.entries()) {
  for (const [i, line] of kitchen.packs.entries()) {
    const [title, description, count, naira, meals, diets] = line.split('|') as [string, string, string, string, string, string];
    products.push({
      ...common(title, description, Number(naira), meals.toLowerCase().split(','), kitchen.cuisine),
      creatorId: creators[k]!,
      category: 'RECIPE_PACK',
      region: kitchen.region,
      recipe: {
        create: {
          cuisine: kitchen.cuisine,
          mealTypes: meals.split(','),
          diets: diets.split(','),
          recipeCount: Number(count),
          sample: kitchen.samples[i % 2]!,
        },
      },
    });
  }
}
/** Who makes what, as positions in CREATORS. */
const makers: Partial<Record<Category, number[]>> = {
  EBOOK: [12, 17], TEMPLATE: [10, 13], COURSE: [15], PRESET: [11, 14], GUIDE: [12, 13], MEAL_PLAN: [16, 0],
};
for (const [category, lines] of Object.entries(SHELVES) as [Category, string[]][]) {
  for (const [i, line] of lines.entries()) {
    const [title, description, naira, tags, region = 'All Africa'] = line.split('|') as [string, string, string, string, string?];
    const who = makers[category]!;
    products.push({
      ...common(title, description, Number(naira), tags.split(',')),
      creatorId: creators[who[i % who.length]!]!,
      category,
      region,
    });
  }
}
// Mix the shelves so the newest products aren't all one kind. The same order every time.
products.sort((a, b) => plain(a.title).split('').reverse().join('').localeCompare(plain(b.title).split('').reverse().join('')));

for (const [i, product] of products.entries()) {
  const createdAt = new Date(start - (45 * DAY + i * 3 * 60 * 60_000));
  await db.product.create({ data: { ...product, createdAt } });
  const body = onePagePdf(product.title, product.description);
  const storageKey = `file/${product.id}/${randomUUID()}`;
  await storage.write(storageKey, body, 'application/pdf');
  await db.productFile.create({
    data: {
      productId: product.id!, kind: 'file', storageKey, contentType: 'application/pdf', sizeBytes: body.length, readyAt: createdAt,
      filename: `${plain(product.title).replace(/ +/g, '-')}.pdf`,
    },
  });
}

// A month of sales for the demo creator, through the same code real sales use.
const mine = products.filter(({ creatorId }) => creatorId === creators[0]);
const people = ['Chidi Eze', 'Ngozi Bello', 'Kwame Asante', 'Fatou Ndiaye', 'Musa Ibrahim', 'Wanjiku Njeri'];
const buyers = await Promise.all(people.map((name, i) => db.user.create({ data: { name, telegramId: BigInt(i + 1) } })));
let sold = 0;
for (let day = 29; day >= 1; day--) {
  for (let n = 0; n < [2, 0, 1, 3, 1, 2, 4][day % 7]!; n++) {
    const who = buyers[sold % buyers.length]!;
    const product = mine[Math.floor(sold / buyers.length) % mine.length]!;
    if (await orders.owns(who.id, product.id!)) continue;
    const at = new Date(start - day * DAY + n * 60 * 60_000);
    clock.now = () => at;
    const inStars = sold % 4 === 3;
    const order = await db.order.create({
      data: {
        buyerId: who.id, productId: product.id!, creatorId: product.creatorId, title: product.title, createdAt: at,
        priceMinor: inStars ? BigInt(product.priceStars) : (product.priceMinor as bigint), currency: inStars ? 'XTR' : 'NGN',
        provider: inStars ? 'STARS' : 'BACHS', idempotencyKey: randomUUID(), requestHash: 'seed',
      },
    });
    await db.$transaction((tx) => orders.paid(tx, order.id, { provider: order.provider, ref: `seed_${order.id}`, cause: 'seed' }));
    await orders.fulfil(order.id);
    sold++;
  }
}
await db.outbox.updateMany({ data: { sentAt: new Date() } }); // nobody needs these messages

console.log(`Added ${products.length} products and ${sold} sales.
Log in as buyer@trivium.example, creator@trivium.example or admin@trivium.example
Password: ${password}`);
await app.close();
