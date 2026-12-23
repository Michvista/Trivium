import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { PRODUCT } from '#lib/queries.ts';
import { get, graph } from '#lib/server/api.ts';
import type { LibraryItem, Listing, Recipe } from '#lib/types.ts';

export const load: PageServerLoad = async (event) => {
  const [{ product, recipePack }, library] = await Promise.all([
    graph<{ product: Listing | null; recipePack: Recipe | null }>(PRODUCT, { id: event.params.id }),
    event.locals.user ? get<LibraryItem[]>(event, '/library') : [],
  ]);
  if (!product) error(404, 'No such product.');
  return { product, recipe: recipePack, owned: library.some(({ productId }) => productId === product.id), kitchen: recipePack !== null };
};
