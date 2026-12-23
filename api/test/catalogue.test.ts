import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Creator, User } from '../src/generated/client.js';
import { Harness } from './harness.js';

let t: Harness;
let seller: { user: User; creator: Creator };

beforeAll(async () => void (t = await Harness.start()));
afterAll(() => t.stop());
beforeEach(async () => {
  await t.reset();
  seller = await t.creator();
});

const PAGE = `query($after: String, $sort: ProductSort) {
  products(first: 3, after: $after, sort: $sort) { items { id title } pageInfo { hasNextPage endCursor } }
}`;

describe('the catalogue', () => {
  it('lists 20 products with their creators in 2 queries', async () => {
    for (let i = 0; i < 20; i++) await t.product((await t.creator(`Creator ${i}`)).creator.id);
    const query = vi.spyOn(pg.Client.prototype, 'query');
    const { data } = await t.graphql('{ products(first: 20) { items { title creator { displayName } } } }');
    const count = query.mock.calls.length;
    query.mockRestore();
    expect(data.products.items).toHaveLength(20);
    expect(count).toBe(2);
  });

  it.each(['NEWEST', 'PRICE_LOW', 'PRICE_HIGH'])('pages by %s with no repeats or gaps, even with equal prices', async (sort) => {
    for (let i = 0; i < 8; i++) await t.product(seller.creator.id, { priceMinor: 100_000n * BigInt(i % 2 ? 2 : 1) });
    const seen: string[] = [];
    let after: string | null = null;
    do {
      const { data } = await t.graphql(PAGE, { after, sort });
      seen.push(...data.products.items.map(({ id }: { id: string }) => id));
      after = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
    } while (after);
    expect(new Set(seen).size).toBe(8);
    expect(seen).toHaveLength(8);
  });

  it('keeps its place when a product is added in the middle of scrolling', async () => {
    for (let i = 0; i < 6; i++) await t.product(seller.creator.id, { title: `Book ${i}`, createdAt: new Date(2026, 0, i + 1) });
    const first = (await t.graphql(PAGE)).data.products;
    await t.product(seller.creator.id, { title: 'Brand new' });
    const second = (await t.graphql(PAGE, { after: first.pageInfo.endCursor })).data.products;
    const titles = [...first.items, ...second.items].map(({ title }) => title);
    expect(titles).toEqual(['Book 5', 'Book 4', 'Book 3', 'Book 2', 'Book 1', 'Book 0']);
  });

  it('finds words with or without their accents', async () => {
    await t.product(seller.creator.id, { title: 'Ẹ̀fọ́ rírò for beginners' });
    const search = async (query: string) =>
      (await t.graphql('query($query: String!) { search(query: $query) { ... on ProductType { title } } }', { query })).data.search.length;
    expect(await Promise.all(['ẹ̀fọ́', 'efo', 'EFO riro', 'begin', 'jollof', "'; & | !", ''].map(search))).toEqual([1, 1, 1, 1, 0, 0, 0]);
  });

  it('refuses queries that are too deep, too big or not ours', async () => {
    const aliases = Array.from({ length: 60 }, (_, i) => `p${i}: products(first: 50) { items { id creator { id } } }`).join(' ');
    expect((await t.graphql(`{ ${aliases} }`)).errors[0].extensions.code).toBe('QUERY_TOO_BIG');
    expect((await t.graphql(PAGE, { after: 'nonsense' })).errors[0].extensions.code).toBe('BAD_USER_INPUT');
    expect((await t.graphql('{ products(first: 5000) { items { id } } }')).errors).toBeDefined();
  });

  it('has no paid file anywhere in its schema, and hides drafts', async () => {
    const { data } = await t.graphql('{ __schema { types { name fields { name } } } }');
    const names = JSON.stringify(data).toLowerCase();
    for (const word of ['storagekey', 'filename', 'email', 'downloadurl', 'payout']) expect(names).not.toContain(word);
    const draft = await t.product(seller.creator.id, { status: 'DRAFT' });
    expect((await t.graphql(`{ product(id: "${draft.id}") { id } }`)).data.product).toBeNull();
    expect((await t.http.get(`/api/products/${draft.id}/cover`)).status).toBe(404);
  });
});
