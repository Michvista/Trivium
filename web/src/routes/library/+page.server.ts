import type { PageServerLoad } from './$types';
import { get } from '#lib/server/api.ts';
import type { LibraryItem } from '#lib/types.ts';

export const load: PageServerLoad = async (event) => ({ items: await get<LibraryItem[]>(event, '/library') });
