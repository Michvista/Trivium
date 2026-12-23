import type { RequestHandler } from './$types';
import { API_URL } from '$app/env/private';

const PASS_ON = ['content-type', 'idempotency-key', 'accept'];
const PASS_BACK = ['content-type', 'cache-control', 'content-security-policy', 'x-request-id'];

/** Passes browser requests to the API, so cookies stay on this site and nothing needs CORS. */
export const fallback: RequestHandler = async ({ request, params, url, locals, getClientAddress }) => {
  const headers = new Headers({ cookie: locals.cookie, 'x-forwarded-for': getClientAddress() });
  for (const name of PASS_ON) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const hasBody = !['GET', 'HEAD'].includes(request.method);
  const response = await fetch(`${API_URL}/api/${params.path}${url.search}`, {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: 'manual',
  }).catch(() => null);
  if (!response) {
    return Response.json({ code: 'UNAVAILABLE', message: 'Trivium is waking up. Try again in a minute.' }, { status: 503 });
  }
  const back = new Headers();
  for (const name of PASS_BACK) {
    const value = response.headers.get(name);
    if (value) back.set(name, value);
  }
  for (const cookie of response.headers.getSetCookie()) back.append('set-cookie', cookie);
  return new Response(response.status === 204 ? null : response.body, { status: response.status, headers: back });
};
