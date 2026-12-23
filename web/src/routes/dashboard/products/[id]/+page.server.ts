import type { PageServerLoad } from './$types';
import { get } from '#lib/server/api.ts';
import type { MyProduct } from '#lib/types.ts';

export const load: PageServerLoad = async (event) => ({ product: await get<MyProduct>(event, `/products/mine/${event.params.id}`) });
