export class Problem extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

/** Calls the API from the browser, through this site's own /api. */
export async function send<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Problem(0, 'OFFLINE', "We couldn't reach Trivium. Check your connection and try again.");
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Problem(response.status, data?.code ?? 'FAILED', data?.message ?? 'Something went wrong. Try again.');
  return data as T;
}

export const explain = (error: unknown) => (error instanceof Problem ? error.message : 'Something went wrong. Try again.');

export async function download(productId: string): Promise<void> {
  const { url } = await send<{ url: string }>('POST', `/library/${productId}/download`);
  location.href = url;
}
