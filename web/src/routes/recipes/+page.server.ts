import type { PageServerLoad } from './$types';
import { CUISINES, DIETS, MEALS } from '#lib/format.ts';
import { CUISINE_COUNTS, PACKS } from '#lib/queries.ts';
import { graph } from '#lib/server/api.ts';
import type { Page } from '#lib/types.ts';

export const load: PageServerLoad = async ({ url }) => {
  const pick = (name: string, allowed: string[]) => allowed.find((value) => value === url.searchParams.get(name)) ?? '';
  const chosen = { cuisine: pick('cuisine', CUISINES), meal: pick('meal', MEALS), diet: pick('diet', DIETS) };
  const variables = {
    filter: { cuisine: chosen.cuisine || null, mealType: chosen.meal || null, diet: chosen.diet || null },
  };
  const [{ cuisines }, { recipePacks }] = await Promise.all([
    graph<{ cuisines: { name: string; packs: number }[] }>(CUISINE_COUNTS),
    graph<{ recipePacks: Page }>(PACKS, variables),
  ]);
  return { cuisines, page: recipePacks, chosen, variables };
};
