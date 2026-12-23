import type { PageServerLoad } from './$types';
import { CATEGORIES, REGIONS } from '#lib/format.ts';
import { PRODUCTS, SEARCH } from '#lib/queries.ts';
import { graph } from '#lib/server/api.ts';
import type { Card, Page } from '#lib/types.ts';

export const load: PageServerLoad = async ({ url }) => {
  const q = url.searchParams.get('q')?.trim() ?? '';
  // Anything we don't recognise in the address is ignored, not an error page.
  const pick = (name: string, allowed: string[]) => allowed.find((value) => value === url.searchParams.get(name)) ?? '';
  const chosen = {
    category: pick('category', Object.keys(CATEGORIES)),
    region: pick('region', REGIONS),
    max: pick('max', ['2500', '5000', '10000']),
    sort: pick('sort', ['NEWEST', 'PRICE_LOW', 'PRICE_HIGH']) || 'NEWEST',
  };
  if (q) {
    const { search } = await graph<{ search: Card[] }>(SEARCH, { query: q });
    return { q, chosen, results: search, page: null, variables: {} };
  }
  const variables = {
    sort: chosen.sort,
    filter: {
      category: chosen.category || null, region: chosen.region || null, priceMax: chosen.max ? Number(chosen.max) : null,
    },
  };
  const { products } = await graph<{ products: Page }>(PRODUCTS, variables);
  return { q, chosen, results: null, page: products, variables };
};
