import type { PageServerLoad } from './$types';
import { get } from '#lib/server/api.ts';
import type { Order } from '#lib/types.ts';

export const load: PageServerLoad = async (event) => ({
  order: await get<Order>(event, `/orders/${event.params.id}`),
  // Only decides which words to show first. It proves nothing about the payment.
  returned: event.url.searchParams.has('checkout_id'),
});
