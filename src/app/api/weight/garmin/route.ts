import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasGarminKey, isProfileMode, profileForGarminKey, setGarminKey } from '@/lib/auth/profile-registry';
import { hasValidRequestOrigin } from '@/lib/auth/request-origin';
import { getRequestProfile, NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import { getGarminSyncTimestamp, importGarminWeights, withProfileDatabase } from '@/lib/db/server-db';

export const dynamic = 'force-dynamic';
const out = (body: object, status = 200) => NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
const denied = () => out({ error: 'Unauthorized' }, 401);
const disabled = () => out({ error: 'Garmin sync requires household profiles.' }, 404);
const unavailable = () => out({ error: 'Garmin sync is temporarily unavailable.' }, 503);
const weightsSchema = z.strictObject({ weights: z.array(z.strictObject({
  sampleId: z.string().regex(/^\d{1,24}$/),
  date: z.iso.date(),
  weightKg: z.number().min(1).max(500),
  recordedAt: z.iso.datetime({ precision: 3 }),
})).max(200) });
const actionSchema = z.strictObject({ action: z.enum(['rotate', 'disconnect']) });

async function readJson(request: Request, limit: number): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const buffer = new Uint8Array(limit);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > limit) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
    return JSON.parse(new TextDecoder().decode(buffer.subarray(0, length)));
  } catch { return null; }
  finally { reader.releaseLock(); }
}

export async function GET(request: Request) {
  if (!isProfileMode()) return disabled();
  try {
    const profile = getRequestProfile(request);
    if (!profile) return denied();
    const configured = hasGarminKey(profile.id);
    const lastSyncedAt = configured ? await withProfileDatabase(profile.id, getGarminSyncTimestamp) : null;
    return out({ configured, lastSyncedAt });
  } catch { return unavailable(); }
}

export async function PATCH(request: Request) {
  if (!isProfileMode()) return disabled();
  if (!hasValidRequestOrigin(request)) return out({ error: 'Invalid origin' }, 403);
  const payload = actionSchema.safeParse(await readJson(request, 1024));
  try {
    const profile = getRequestProfile(request);
    if (!profile) return denied();
    if (!payload.success) return out({ error: 'Invalid Garmin settings request.' }, 400);
    const key = setGarminKey(profile.id, payload.data.action);
    return out({ configured: Boolean(key), ...(key ? { key } : {}) });
  } catch { return unavailable(); }
}

export async function POST(request: Request) {
  if (!isProfileMode()) return disabled();
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return denied();
  try {
    if (!profileForGarminKey(token)) return denied();
    const payload = weightsSchema.safeParse(await readJson(request, 65536));
    if (!payload.success) return out({ error: 'Invalid Garmin weight batch.' }, 400);
    // Recheck after reading the body so a revoked key cannot finish an upload in progress.
    const profile = profileForGarminKey(token);
    if (!profile) return denied();
    const items = payload.data.weights.map(({ sampleId, ...weight }) => ({ ...weight, id: `garmin:${sampleId}` }));
    const imported = await withProfileDatabase(profile.id, () => importGarminWeights(items));
    return out({ imported });
  } catch { return unavailable(); }
}
