import { observeApi } from '@/lib/server-diagnostics';
import { NextResponse } from 'next/server';
import { hasValidRequestOrigin } from '@/lib/auth/request-origin';
import { consumeTotp, totpEnabled } from '@/lib/auth/profile-totp';
import { NO_STORE_HEADERS, SYNC_SESSION_COOKIE, SYNC_SESSION_MAX_AGE_SECONDS, createSyncSessionToken, getBrowserProfile, getRequestProfile, isSyncAuthConfigured, isSyncRequestAuthenticated, readSessionCookie, verifyPassphrase } from '@/lib/auth/sync-auth';
import { authenticateProfile, checkRateLimit, createSession, isMasterConfigured, isProfileMode, revokeSession } from '@/lib/auth/profile-registry';

export const dynamic = 'force-dynamic';
const out = (data: object, status = 200) => NextResponse.json(data, { status, headers: NO_STORE_HEADERS });

export function GET(request?: Request) {
  if (!isProfileMode()) return out({ authRequired: isSyncAuthConfigured(), authenticated: isSyncRequestAuthenticated(request) });
  const profile = getBrowserProfile(request);
  return out({ profileMode: true, profileManagementEnabled: isMasterConfigured(), authRequired: true, authenticated: Boolean(profile), profile });
}

function sessionCookie(response: NextResponse, token: string) {
  response.cookies.set(SYNC_SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'lax', path: '/', secure: process.env.NODE_ENV === 'production',
    maxAge: token ? SYNC_SESSION_MAX_AGE_SECONDS : 0,
  });
  return response;
}

async function postHandler(request: Request) {
  const household = isProfileMode();
  if (!household && !isSyncAuthConfigured()) return out({ ok: true, authRequired: false, authenticated: true });
  if (!hasValidRequestOrigin(request)) return out({ ok: false, error: 'Invalid origin' }, 403);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return out({ ok: false, error: 'Invalid JSON request body' }, 400);
  const passphrase = typeof body.passphrase === 'string' ? body.passphrase : '';
  if (household) {
    const scope = 'login:global';
    if (!checkRateLimit(scope, 'check')) return out({ ok: false, error: 'Too many attempts. Try again later.' }, 429);
    const profile = authenticateProfile(passphrase);
    if (!profile) {
      checkRateLimit(scope, 'fail');
      return out({ ok: false, error: 'Invalid unlock key', authRequired: true, authenticated: false }, 401);
    }
    if (totpEnabled(profile.id)) {
      const code = typeof body.code === 'string' && body.code.length <= 64 ? body.code.trim() : '';
      if (!code || !consumeTotp(profile.id, code)) {
        if (code) checkRateLimit(scope, 'fail');
        return out({ secondFactorRequired: true, authenticated: false, error: code ? 'Invalid or already used verification code.' : 'Enter your authenticator code or a recovery code.' }, 401);
      }
    }
    checkRateLimit(scope, 'reset');
    const previous = readSessionCookie(request);
    if (previous) revokeSession(previous);
    return sessionCookie(out({ ok: true, profileMode: true, authRequired: true, authenticated: true, profile }), createSession(profile.id));
  }
  if (!verifyPassphrase(passphrase)) return out({ ok: false, error: 'Invalid passphrase', authRequired: true, authenticated: false }, 401);
  return sessionCookie(out({ ok: true, authRequired: true, authenticated: true }), createSyncSessionToken());
}

export function DELETE(request?: Request) {
  if (!hasValidRequestOrigin(request)) return out({ ok: false, error: 'Invalid origin' }, 403);
  const authRequired = isSyncAuthConfigured();
  if (isProfileMode()) {
    if (!getRequestProfile(request)) return out({ ok: false, error: 'Profile session changed' }, 409);
    const token = readSessionCookie(request);
    if (token) revokeSession(token);
  }
  return sessionCookie(out({ ok: true, authRequired, authenticated: !authRequired }), '');
}

export const POST = observeApi('auth_session', postHandler);
