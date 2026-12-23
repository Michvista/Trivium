import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { toLogin } from '#lib/server/api.ts';

export const load: PageServerLoad = (event) => {
  if (!event.locals.user) toLogin(event);
  if (event.locals.user.role !== 'CREATOR') redirect(303, '/sell');
};
