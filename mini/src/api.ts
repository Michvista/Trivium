import { telegram } from './telegram.ts';

export interface User { id: string; name: string; email: string | null; telegramLinked: boolean }
export interface Item {
  id: string; title: string; coverUrl: string; priceStars: number;
  creator: { displayName: string };
  category?: string; cuisine?: string; recipeCount?: number;
}
export interface Full extends Item { description: string }
export interface Pack {
  mealTypes: string[]; diets: string[]; recipeCount: number; cuisine: string;
  sample: { title: string; serves: number; minutes: number; ingredients: string[]; steps: string[] };
}
export interface Order { id: string; title: string; state: 'PENDING' | 'EXPIRED' | 'PAID' | 'FULFILLED' | 'REFUNDED'; payUrl: string | null }
export interface Purchase { productId: string; title: string; creator: string; coverUrl: string }

export class Problem extends Error {}
let token = '';
export let me: User;

async function request<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<[number, T]> {
  try {
    const response = await fetch(`/api${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return [response.status, await response.json()];
  } catch {
    throw new Problem("We couldn't reach Trivium. Check your connection and try again.");
  }
}

/** Sends Telegram's signed text to the server, which checks it. Nothing here decides who you are. */
export async function login(): Promise<void> {
  const [status, body] = await request<{ token: string; user: User; message?: string }>('POST', '/auth/telegram', { initData: telegram().initData });
  if (status !== 200) throw new Problem(body.message ?? 'Open Trivium from Telegram.');
  use(body);
}
function use(session: { token: string; user: User }): void {
  token = session.token;
  me = session.user;
}

export async function call<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  let [status, data] = await request<T & { message?: string }>(method, path, body, headers);
  if (status === 401) {
    await login();
    [status, data] = await request<T & { message?: string }>(method, path, body, headers);
  }
  if (status >= 400) throw new Problem(data.message ?? 'Something went wrong. Try again.');
  return data;
}

export async function link(code: string): Promise<void> {
  use(await call('POST', '/auth/link', { code }));
}

export async function graph<T>(query: string, variables: object = {}): Promise<T> {
  const { data, errors } = await call<{ data: T; errors?: unknown[] }>('POST', '/graphql', { query, variables });
  if (errors) throw new Problem('Something went wrong. Try again.');
  return data;
}

// Only the price in Stars is ever asked for. Telegram doesn't allow another way to pay in here.
const CARD = 'id title coverUrl priceStars creator { displayName }';
export const HOME = `{ products(first: 20) { items { ${CARD} category } } }`;
export const CATEGORY = `query($category: Category!) { products(first: 50, filter: { category: $category }) { items { ${CARD} } } }`;
export const RECIPES = `query($cuisine: String) {
  cuisines { name }
  recipePacks(first: 30, filter: { cuisine: $cuisine }) { items { ${CARD} cuisine recipeCount } }
}`;
export const PRODUCT = `query($id: ID!) {
  product(id: $id) { ${CARD} category description }
  recipePack(id: $id) { cuisine mealTypes diets recipeCount sample { title serves minutes ingredients steps } }
}`;
