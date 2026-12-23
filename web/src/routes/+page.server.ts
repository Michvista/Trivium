import type { PageServerLoad } from './$types';
import { HOME } from '#lib/queries.ts';
import { graph } from '#lib/server/api.ts';
import type { Page } from '#lib/types.ts';

export const load: PageServerLoad = async () => {
  const { products, recipePacks } = await graph<{ products: Page; recipePacks: Page }>(HOME);
  return { newest: products.items, packs: recipePacks.items };
};
