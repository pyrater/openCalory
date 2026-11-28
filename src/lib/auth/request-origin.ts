/** Reverse proxies can give Next.js an internal URL. Trust a configured
 * browser-facing origin, never client-supplied forwarding headers. */
export function hasValidRequestOrigin(request?: Request): boolean {
  if (!request) return true;
  const configured = process.env.OPENCALORY_PUBLIC_ORIGIN?.trim();
  const publicUrl = configured ? URL.parse(configured) : null;
  if (configured && (!publicUrl || publicUrl.protocol !== 'https:' ||
    publicUrl.href !== `${publicUrl.origin}/`)) {
    return false;
  }
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false;
  const origin = request.headers.get('origin');
  return origin === null || origin === (publicUrl?.origin ?? new URL(request.url).origin);
}
