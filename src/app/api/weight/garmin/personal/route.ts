import { observeApi } from '@/lib/server-diagnostics';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { GarminPersonalError, personalStatus, setPersonalKey, syncPersonalWeights } from '@/lib/auth/garmin-personal';
import { isProfileMode } from '@/lib/auth/profile-registry';
import { hasValidRequestOrigin } from '@/lib/auth/request-origin';
import { getRequestProfile, NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import { readLimitedJson } from '@/lib/http/read-limited-json';

export const dynamic = 'force-dynamic';
const out = (body: object, status = 200) => NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
const denied = () => out({ error: 'Sign in to your household profile first.' }, 401);
const failed = () => out({ error: 'Garmin sync is temporarily unavailable.' }, 503);
const actions = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('save'), key: z.string().trim().regex(/^[!-~]{1,4096}$/) }),
  z.strictObject({ action: z.literal('disconnect') }),
  z.strictObject({ action: z.literal('sync') }),
]);

async function getHandler(request: Request) {
  try {
    const profile = isProfileMode() && getRequestProfile(request);
    return profile ? out(personalStatus(profile.id)) : denied();
  } catch { return failed(); }
}

async function patchHandler(request: Request) {
  const origin = URL.parse(request.headers.get('origin') ?? '');
  if (!origin || !hasValidRequestOrigin(request)) return out({ error: 'Invalid request origin.' }, 403);
  if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))) {
    return out({ error: 'Open Settings over HTTPS to manage your Garmin key.' }, 403);
  }
  try {
    const profile = isProfileMode() && getRequestProfile(request);
    if (!profile) return denied();
    const payload = actions.safeParse(await readLimitedJson(request, 8192));
    if (!payload.success) return out({ error: 'Enter a valid Garmin Personal API key or action.' }, 400);
    if (getRequestProfile(request)?.id !== profile.id) return denied();
    switch (payload.data.action) {
      case 'save': setPersonalKey(profile.id, payload.data.key); break;
      case 'disconnect': setPersonalKey(profile.id, null); break;
      case 'sync': {
        const imported = await syncPersonalWeights(profile.id);
        return out({ ...personalStatus(profile.id), imported });
      }
    }
    return out(personalStatus(profile.id));
  } catch (error) {
    return error instanceof GarminPersonalError ? out({ error: error.message }, error.status) : failed();
  }
}

export const GET = observeApi('garmin_settings', getHandler);

export const PATCH = observeApi('garmin_settings', patchHandler);
