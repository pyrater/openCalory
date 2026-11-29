import { observeApi } from '@/lib/server-diagnostics';
import { NextResponse } from 'next/server';
import { hasValidRequestOrigin } from '@/lib/auth/request-origin';
import { consumeTotp, totpEnabled } from '@/lib/auth/profile-totp';
import { PROFILE_KEY_MIN_LENGTH } from '@/lib/auth/profile-contract';
import { NO_STORE_HEADERS, getRequestProfile } from '@/lib/auth/sync-auth';
import { authenticateProfile, checkRateLimit, createProfile, disableProfile, isProfileMode, renameProfile, rotatePassphrase, rotateShortcut, verifyMasterKey } from '@/lib/auth/profile-registry';
import { deleteProfileDatabase } from '@/lib/db/server-db';

export const dynamic = 'force-dynamic';
const out = (data: object, status = 200) => NextResponse.json(data, { status, headers: NO_STORE_HEADERS });
const denied = () => out({ ok: false, error: 'Unauthorized' }, 401);

function verifiesSecondFactor(id: string, code: unknown) {
  return !totpEnabled(id) || (typeof code === 'string' && code.length <= 64 && consumeTotp(id, code));
}

function guard(request: Request) {
  if (!isProfileMode()) return out({ ok: false, error: 'Profile mode is disabled' }, 404);
  if (!hasValidRequestOrigin(request)) return out({ ok: false, error: 'Invalid origin' }, 403);
}

async function payload(request: Request): Promise<Record<string, unknown> | null> {
  const body = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
}

async function postHandler(request: Request) {
  const error = guard(request);
  if (error) return error;
  const body = await payload(request);
  if (!body) return out({ ok: false, error: 'Invalid request' }, 400);
  const scope = 'profile-create';
  if (!checkRateLimit(scope, 'check')) return out({ ok: false, error: 'Too many attempts. Try again later.' }, 429);
  if (typeof body.masterKey !== 'string' || !verifyMasterKey(body.masterKey)) {
    checkRateLimit(scope, 'fail');
    return denied();
  }
  checkRateLimit(scope, 'reset');
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const key = typeof body.passphrase === 'string' ? body.passphrase.trim() : '';
  if (!name || name.length > 60 || key.length < PROFILE_KEY_MIN_LENGTH || key.length > 256) return out({ ok: false, error: `Use a name up to 60 characters and an unlock key of ${PROFILE_KEY_MIN_LENGTH}–256 characters.` }, 400);
  if (verifyMasterKey(key) || authenticateProfile(key)) return out({ ok: false, error: 'Choose a different unlock key.' }, 409);
  return out({ ok: true, profile: createProfile(name, key) }, 201);
}

async function patchHandler(request: Request) {
  const error = guard(request);
  if (error) return error;
  const body = await payload(request);
  const profile = getRequestProfile(request);
  if (!profile) return denied();
  if (!body) return out({ ok: false, error: 'Invalid request' }, 400);
  if (typeof body.name === 'string' && body.name.trim() && body.name.trim().length <= 60) {
    const name = body.name.trim();
    renameProfile(profile.id, name);
    return out({ ok: true, profile: { ...profile, name } });
  }
  if (body.rotateShortcut === true) return out({ ok: true, shortcutKey: rotateShortcut(profile.id) });
  if (typeof body.passphrase === 'string' && typeof body.newPassphrase === 'string') {
    const scope = `rotate:${profile.id}`;
    if (!checkRateLimit(scope, 'check')) return out({ ok: false, error: 'Too many attempts. Try again later.' }, 429);
    if (!authenticateProfile(body.passphrase, profile.id) || !verifiesSecondFactor(profile.id, body.code) || !rotatePassphrase(profile.id, body.passphrase, body.newPassphrase)) {
      checkRateLimit(scope, 'fail');
      return out({ ok: false, error: `Check your current key, verification code if enabled, and that the new key is unique and at least ${PROFILE_KEY_MIN_LENGTH} characters.` }, 400);
    }
    checkRateLimit(scope, 'reset');
    return out({ ok: true });
  }
  return out({ ok: false, error: 'Unsupported profile update' }, 400);
}

async function deleteHandler(request: Request) {
  const error = guard(request);
  if (error) return error;
  const body = await payload(request);
  const profile = getRequestProfile(request);
  if (!profile) return denied();
  const scope = `delete:${profile.id}`;
  if (!checkRateLimit(scope, 'check')) return out({ ok: false, error: 'Too many attempts. Try again later.' }, 429);
  if (typeof body?.passphrase !== 'string' || !authenticateProfile(body.passphrase, profile.id) || !verifiesSecondFactor(profile.id, body.code) || !disableProfile(profile.id, body.passphrase)) {
    checkRateLimit(scope, 'fail');
    return out({ ok: false, error: 'Check your unlock key and verification code if enabled.' }, 400);
  }
  try {
    await deleteProfileDatabase(profile.id);
    return out({ ok: true, deleted: true });
  } catch {
    return out({ ok: false, revoked: true, error: 'Account disabled. The server could not remove its database file; contact the server administrator.' }, 503);
  }
}

export const POST = observeApi('profile', postHandler);

export const PATCH = observeApi('profile', patchHandler);

export const DELETE = observeApi('profile', deleteHandler);
