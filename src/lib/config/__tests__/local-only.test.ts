import { beforeEach, describe, expect, it } from 'vitest';
import { isLocalOnlyMode, isServerLocalOnlyEnv, isUserLocalOnly, setUserLocalOnly } from '../local-only';
import { isLocalOnlyApiBlocked, proxy } from '../../../proxy';
import { NextRequest } from 'next/server';

describe('Local-Only boundaries', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete process.env.LOCAL_ONLY;
    delete process.env.NEXT_PUBLIC_LOCAL_ONLY;
  });

  it('blocks API routes server-side while preserving auth/session routes', () => {
    expect(isLocalOnlyApiBlocked('/api/db/sync', true)).toBe(true);
    expect(isLocalOnlyApiBlocked('/api/ai/meal-scan', true)).toBe(true);
    expect(isLocalOnlyApiBlocked('/api/auth/sync-session', true)).toBe(false);
    expect(isLocalOnlyApiBlocked('/settings', true)).toBe(false);
    expect(isLocalOnlyApiBlocked('/api/db/sync', false)).toBe(false);
    process.env.LOCAL_ONLY = 'true';
    const blocked = proxy(new NextRequest('http://localhost/api/ai/meal-scan'));
    expect(blocked?.status).toBe(403);
    expect(blocked?.headers.get('cache-control')).toContain('no-store');
    const auth = proxy(new NextRequest('http://localhost/api/auth/sync-session'));
    expect(auth?.headers.get('x-middleware-next')).toBe('1');
  });

  it('recognizes server flags and prevents user Local-Only from household mode', () => {
    process.env.LOCAL_ONLY = 'true';
    expect(isServerLocalOnlyEnv()).toBe(true);
    delete process.env.LOCAL_ONLY;
    window.localStorage.setItem('opencalory_profile_mode', '1');
    setUserLocalOnly(true);
    expect(isUserLocalOnly()).toBe(false);
    expect(isLocalOnlyMode()).toBe(false);
  });
});
