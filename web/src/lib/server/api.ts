import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { API_URL } from '$app/env/private';

/** REST from the server, as whoever is visiting. */
export async function get<T>(event: RequestEvent, path: string): Promise<T> {
  const response = await fetch(`${API_URL}/api${path}`, { headers: { cookie: event.locals.cookie } }).catch(() => null);
  if (!response) error(503, 'Trivium is waking up. Try again in a minute.');
  if (response.status === 401) toLogin(event);
  const body = await response.json();
  if (!response.ok) error(response.status, { message: body.message, code: body.code });
  return body as T;
}

export async function graph<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch(`${API_URL}/api/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  }).catch(() => null);
  if (!response) error(503, 'Trivium is waking up. Try again in a minute.');
  const { data, errors } = await response.json();
  if (errors) error(errors[0].extensions?.code === 'BAD_USER_INPUT' ? 404 : 500, errors[0].message);
  return data as T;
}

export function toLogin(event: RequestEvent): never {
  redirect(303, `/login?next=${encodeURIComponent(event.url.pathname + event.url.search)}`);
}
