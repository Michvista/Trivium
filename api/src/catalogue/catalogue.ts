import { Injectable } from '@nestjs/common';
import { GraphQLError } from 'graphql';
import { z } from 'zod';
import { Database } from '../common/database.js';
import { type Creator, Prisma } from '../generated/client.js';
import { Money } from '../money/money.js';
import { plain } from '../products/search-text.js';
import {
  type CuisineCount,
  type PageInfo,
  type ProductFilter,
  ProductSort,
  type ProductType,
  type RecipeFilter,
  type RecipePackType,
  type SampleRecipe,
} from './types.js';

type Row = Prisma.ProductGetPayload<{ include: { recipe: true } }>;
export interface PageArgs {
  sort: ProductSort;
  first: number;
  after?: string | null;
}
export const MAX_PAGE = 50;

const Cursor = z.tuple([z.string(), z.uuid()]);
const badInput = (message: string) => new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });

@Injectable()
export class Catalogue {
  constructor(private readonly db: Database) {}

  async product(id: string): Promise<ProductType | null> {
    const row = await this.findPublished(id);
    return row && toProduct(row);
  }

  async recipePack(id: string): Promise<RecipePackType | null> {
    const row = await this.findPublished(id);
    return row?.recipe ? toPack(row) : null;
  }

  async products(filter: ProductFilter, page: PageArgs) {
    const where: Prisma.ProductWhereInput = {
      ...(filter.category ? { category: filter.category } : {}),
      ...(filter.region ? { region: filter.region } : {}),
      ...(filter.creatorId ? { creatorId: asId(filter.creatorId) } : {}),
      priceMinor: priceRange(filter),
    };
    const { rows, pageInfo } = await this.page(where, page, false);
    return { items: rows.map(toProduct), pageInfo };
  }

  async recipePacks(filter: RecipeFilter, page: PageArgs) {
    const where: Prisma.ProductWhereInput = {
      priceMinor: priceRange(filter),
      recipe: {
        is: {
          ...(filter.cuisine ? { cuisine: filter.cuisine } : {}),
          ...(filter.mealType ? { mealTypes: { has: filter.mealType } } : {}),
          ...(filter.diet ? { diets: { has: filter.diet } } : {}),
        },
      },
    };
    const { rows, pageInfo } = await this.page(where, page, true);
    return { items: rows.map(toPack), pageInfo };
  }

  async cuisines(): Promise<CuisineCount[]> {
    const counts = await this.db.recipeDetails.groupBy({
      by: ['cuisine'],
      where: { product: { status: 'PUBLISHED' } },
      _count: true,
      orderBy: [{ _count: { cuisine: 'desc' } }, { cuisine: 'asc' }],
    });
    return counts.map((row) => ({ name: row.cuisine, packs: row._count }));
  }

  async search(query: string, first: number): Promise<(ProductType | RecipePackType)[]> {
    // Every word has to match, and the last one may be half typed.
    const words = plain(query.slice(0, 100)).split(' ').filter(Boolean).slice(0, 8);
    if (words.length === 0) return [];
    const terms = words.map((word) => `${word}:*`).join(' & ');
    const ranked = await this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM products
      WHERE status = 'PUBLISHED' AND to_tsvector('simple', search_text) @@ to_tsquery('simple', ${terms})
      ORDER BY ts_rank(to_tsvector('simple', search_text), to_tsquery('simple', ${terms})) DESC, created_at DESC, id
      LIMIT ${checkSize(first)}`;
    const rows = await this.db.product.findMany({
      where: { id: { in: ranked.map(({ id }) => id) } },
      include: { recipe: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ranked.flatMap(({ id }) => {
      const row = byId.get(id);
      return row ? [row.recipe ? toPack(row) : toProduct(row)] : [];
    });
  }

  creators(ids: readonly string[]): Promise<Creator[]> {
    return this.db.creator.findMany({ where: { id: { in: [...ids] } } });
  }

  creator(id: string): Promise<Creator | null> {
    return this.db.creator.findUnique({ where: { id: asId(id) } });
  }

  /**
   * The cursor holds the last item's sort value and its ID. The ID breaks ties,
   * so items with the same price are neither skipped nor repeated.
   */
  private async page(filter: Prisma.ProductWhereInput, { sort, first, after }: PageArgs, withRecipe: boolean) {
    const size = checkSize(first);
    const field = sort === ProductSort.NEWEST ? 'createdAt' : 'priceMinor';
    const direction = sort === ProductSort.PRICE_LOW ? 'asc' : 'desc';
    const beyond = direction === 'asc' ? 'gt' : 'lt';

    const conditions: Prisma.ProductWhereInput[] = [{ status: 'PUBLISHED' }, filter];
    if (after) {
      const [text, id] = readCursor(after);
      const value = sort === ProductSort.NEWEST ? toDate(text) : toBigInt(text);
      conditions.push({ OR: [{ [field]: { [beyond]: value } }, { [field]: value, id: { [beyond]: id } }] });
    }
    // One extra row says whether there's another page.
    const rows = (await this.db.product.findMany({
      where: { AND: conditions },
      orderBy: [{ [field]: direction }, { id: direction }],
      take: size + 1,
      include: { recipe: withRecipe },
    })) as Row[];
    const items = rows.slice(0, size);
    const last = items.at(-1);
    const pageInfo: PageInfo = {
      hasNextPage: rows.length > size,
      endCursor: last
        ? writeCursor(sort === ProductSort.NEWEST ? last.createdAt.toISOString() : last.priceMinor.toString(), last.id)
        : null,
    };
    return { rows: items, pageInfo };
  }

  private findPublished(id: string): Promise<Row | null> {
    return this.db.product.findFirst({ where: { id: asId(id), status: 'PUBLISHED' }, include: { recipe: true } });
  }
}

const writeCursor = (value: string, id: string) => Buffer.from(JSON.stringify([value, id])).toString('base64url');

function readCursor(cursor: string): [string, string] {
  try {
    return Cursor.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString()));
  } catch {
    throw badInput('That cursor is not one of ours.');
  }
}

function toDate(text: string): Date {
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) throw badInput('That cursor belongs to a different sort.');
  return date;
}

function toBigInt(text: string): bigint {
  if (!/^\d+$/.test(text)) throw badInput('That cursor belongs to a different sort.');
  return BigInt(text);
}

function asId(id: string): string {
  if (!z.uuid().safeParse(id).success) throw badInput('That is not a valid ID.');
  return id;
}

function checkSize(first: number): number {
  if (first < 1 || first > MAX_PAGE) throw badInput(`Ask for 1 to ${MAX_PAGE} items.`);
  return first;
}

function priceRange({ priceMin, priceMax }: { priceMin?: number | null; priceMax?: number | null }) {
  const minor = (naira: number) => BigInt(Math.round(Math.min(Math.max(naira, 0), 1e9) * 100));
  return {
    ...(priceMin != null ? { gte: minor(priceMin) } : {}),
    ...(priceMax != null ? { lte: minor(priceMax) } : {}),
  };
}

function toListing(row: Row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    price: Money.of(row.priceMinor, row.currency).toJSON(),
    priceStars: row.priceStars,
    region: row.region,
    tags: row.tags,
    // The key's last part changes with each new cover, so caches don't show the old one.
    coverUrl: `/api/products/${row.id}/cover${row.coverKey ? `?v=${row.coverKey.slice(-8)}` : ''}`,
    createdAt: row.createdAt,
    creatorId: row.creatorId,
  };
}

const toProduct = (row: Row): ProductType => ({ ...toListing(row), category: row.category });

function toPack(row: Row): RecipePackType {
  const { cuisine, mealTypes, diets, recipeCount, sample } = row.recipe!;
  return { ...toListing(row), cuisine, mealTypes, diets, recipeCount, sample: sample as unknown as SampleRecipe };
}
