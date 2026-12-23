import type { RequestEvent } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { API_URL } from '$app/env/private';

/** Reads each cookie the API sets and sets it here too. */
function copyCookies(event: RequestEvent, response: Response): void {
  for (const line of response.headers.getSetCookie()) {
    const [pair = '', ...attributes] = line.split(';').map((part) => part.trim());
    const [name = '', value = ''] = pair.split('=');
    const maxAge = attributes.find((part) => part.toLowerCase().startsWith('max-age='))?.split('=')[1];
    if (!value) event.cookies.delete(name, { path: '/' });
    else {
      event.cookies.set(name, decodeURIComponent(value), {
        path: '/', httpOnly: true, sameSite: 'lax', maxAge: Number(maxAge),
        secure: attributes.some((part) => part.toLowerCase() === 'secure'),
      });
    }
  }
}

/** Access tokens last 15 minutes. This swaps an expired one before anything else runs, so nobody notices. */
export const handle: Handle = async ({ event, resolve }) => {
  const { cookies, locals, url } = event;
  const isAuth = /^\/api\/auth\/(login|register|refresh|logout)$/.test(url.pathname);
  if (!isAuth && !cookies.get('access') && cookies.get('refresh')) {
    const response = await fetch(`${API_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: { cookie: `refresh=${cookies.get('refresh')}` },
    }).catch(() => null);
    if (response) copyCookies(event, response);
  }
  locals.cookie = ['access', 'refresh'].flatMap((name) => (cookies.get(name) ? [`${name}=${cookies.get(name)}`] : [])).join('; ');
  locals.user = null;
  if (cookies.get('access') && !url.pathname.startsWith('/api/')) {
    const me = await fetch(`${API_URL}/api/auth/me`, { headers: { cookie: locals.cookie } }).catch(() => null);
    if (me?.ok) locals.user = await me.json();
  }
  return resolve(event);
};
