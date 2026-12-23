import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { get, toLogin } from '#lib/server/api.ts';
import type { CreatorProfile, Dashboard, MyProduct } from '#lib/types.ts';

export const load: PageServerLoad = async (event) => {
  if (!event.locals.user) toLogin(event);
  if (event.locals.user.role !== 'CREATOR') redirect(303, '/sell');
  const [me, stats, products] = await Promise.all([
    get<CreatorProfile>(event, '/creators/me'),
    get<Dashboard>(event, '/creators/me/dashboard'),
    get<MyProduct[]>(event, '/products/mine'),
  ]);
  return { me, stats, products };
};
