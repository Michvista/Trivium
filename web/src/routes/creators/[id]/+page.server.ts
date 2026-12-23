import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { CREATOR } from '#lib/queries.ts';
import { graph } from '#lib/server/api.ts';
import type { Page } from '#lib/types.ts';

export const load: PageServerLoad = async ({ params }) => {
  const { creator, products } = await graph<{ creator: { displayName: string; bio: string } | null; products: Page }>(CREATOR, { id: params.id });
  if (!creator) error(404, 'No such creator.');
  return { creator, items: products.items };
};
