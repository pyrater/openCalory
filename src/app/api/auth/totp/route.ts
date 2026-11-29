import { observeApi } from '@/lib/server-diagnostics';
import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getRequestProfile, NO_STORE_HEADERS, readSessionCookie } from '@/lib/auth/sync-auth';
import { hasValidRequestOrigin } from '@/lib/auth/request-origin';
import { authenticateProfile, checkRateLimit } from '@/lib/auth/profile-registry';
import { confirmTotp, disableTotp, startTotp, totpEnabled } from '@/lib/auth/profile-totp';

export const dynamic = 'force-dynamic';
const out = (body: object, status = 200) => NextResponse.json(body, { status, headers: NO_STORE_HEADERS });

export function GET(request: Request) {
  const profile = getRequestProfile(request);
  return profile ? out({ enabled: totpEnabled(profile.id) }) : out({ error: 'Unauthorized' }, 401);
}

async function postHandler(request: Request) {
  if (!hasValidRequestOrigin(request)) return out({ error: 'Invalid origin' }, 403);
  const body = await request.json().catch(() => null);
  const profile = getRequestProfile(request);
  const session = readSessionCookie(request);
  if (!profile || !session) return out({ error: 'Unauthorized' }, 401);
  const scope = `totp-settings:${profile.id}`;
  if (!checkRateLimit(scope, 'check')) return out({ error: 'Too many attempts. Try again later.' }, 429);
  const invalid = (error: string) => { checkRateLimit(scope, 'fail'); return out({ error }, 400); };
  const code = typeof body?.code === 'string' && body.code.length <= 64 ? body.code.trim() : '';
  if (body?.action === 'confirm') {
    const recoveryCodes = confirmTotp(profile.id, session, code);
    if (!recoveryCodes) return invalid('Invalid or expired code. Wait for a fresh code or restart setup.');
    checkRateLimit(scope, 'reset');
    return out({ enabled: true, recoveryCodes });
  }
  if (body?.action !== 'start' && body?.action !== 'disable') return out({ error: 'Invalid request' }, 400);
  if (typeof body.passphrase !== 'string' || !authenticateProfile(body.passphrase, profile.id)) return invalid('Incorrect unlock key.');
  if (body.action === 'disable') {
    if (!disableTotp(profile.id, session, code)) return invalid('Enter a fresh authenticator code or an unused recovery code.');
    checkRateLimit(scope, 'reset');
    return out({ enabled: false });
  }
  const secret = startTotp(profile.id, session);
  if (!secret) return out({ error: 'Two-step verification is already enabled.' }, 409);
  const label = encodeURIComponent(`openCalory:${profile.name}`);
  const uri = `otpauth://totp/${label}?secret=${secret}&issuer=openCalory&algorithm=SHA1&digits=6&period=30`;
  return out({ secret, qrCode: await QRCode.toDataURL(uri, { width: 224, margin: 2, errorCorrectionLevel: 'M' }) });
}

export const POST = observeApi('auth_totp', postHandler);
