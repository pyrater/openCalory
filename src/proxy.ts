import { NextResponse, type NextRequest } from 'next/server';
import { isServerLocalOnlyEnv } from '@/lib/config/local-only';

const LOCAL_ONLY_EXEMPT_API_PREFIXES = ['/api/auth/'] as const;
const BUNDLED_CATALOG_PATHS = new Set(['/api/foods/manifest', '/api/foods/catalog']);

/** Keep sign-in/session verification reachable; block data egress and integrations. */
export function isLocalOnlyApiBlocked(pathname: string, enabled = isServerLocalOnlyEnv()): boolean {
  if (!enabled || !pathname.startsWith('/api/')) return false;
  if (BUNDLED_CATALOG_PATHS.has(pathname)) return false;
  return !LOCAL_ONLY_EXEMPT_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function proxy(request: NextRequest) {
  if (!isLocalOnlyApiBlocked(request.nextUrl.pathname)) return NextResponse.next();
  return NextResponse.json(
    { error: 'Disabled in Local-Only mode' },
    {
      status: 403,
      headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0' },
    },
  );
}

export const config = { matcher: '/api/:path*' };
