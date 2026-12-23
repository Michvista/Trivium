/** Only paths on this site. Otherwise /login?next=https://bad.example sends people there. */
export function safeNext(url: URL, fallback = '/library'): string {
  const next = url.searchParams.get('next') ?? '';
  return /^\/(?![/\\])[^\\]*$/.test(next) ? next : fallback;
}
