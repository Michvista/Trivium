import type { PageServerLoad } from './$types';
import { toLogin } from '#lib/server/api.ts';

export const load: PageServerLoad = (event) => ({ user: event.locals.user ?? toLogin(event) });
