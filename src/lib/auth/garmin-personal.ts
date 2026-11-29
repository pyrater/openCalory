import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { linkSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { isProfileMode, openProfileRegistry, ownerDatabasePath } from './profile-registry';
import { importGarminWeights, withProfileDatabase } from '@/lib/db/server-db';
import { garminTransportCode, logGarminSync, type GarminSyncStage } from './garmin-log';

const origin = 'https://personal.connectapi.garmin.com';
const hour = 3_600_000;
const tokenSchema = z.string().max(8192).regex(/^[\w-]+\.[\w-]+\.[\w-]+$/);
const weightsSchema = z.array(z.object({
  calendarDate: z.iso.date(), timestampGMT: z.number().int().positive().max(1e14), weight: z.number().min(1).max(500),
})).max(2000);

export class GarminPersonalError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function encryptionKey(create = false): Buffer {
  const file = `${ownerDatabasePath()}.garmin-key`;
  if (create) {
    try { return readFileSync(file); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    const temporary = `${file}.${randomUUID()}`;
    writeFileSync(temporary, randomBytes(32), { flag: 'wx', mode: 0o600 });
    try { linkSync(temporary, file); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    finally { unlinkSync(temporary); }
  }
  return readFileSync(file);
}

function seal(id: string, key: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(true), iv);
  cipher.setAAD(Buffer.from(id));
  const data = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
}

function unseal(id: string, secret: string): string {
  const data = Buffer.from(secret, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), data.subarray(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8');
}

export function personalStatus(id: string) {
  const db = openProfileRegistry();
  try {
    const row = db.prepare('SELECT last_success FROM garmin_personal WHERE profile_id=?').get(id);
    return { connected: Boolean(row), lastSyncedAt: row?.last_success ? new Date(Number(row.last_success)).toISOString() : null };
  } finally { db.close(); }
}

export function setPersonalKey(id: string, key: string | null) {
  const db = openProfileRegistry();
  try {
    if (key === null) db.prepare('DELETE FROM garmin_personal WHERE profile_id=?').run(id);
    else db.prepare(`INSERT INTO garmin_personal(profile_id,secret)
      SELECT id,? FROM profiles WHERE id=? AND active=1
      ON CONFLICT(profile_id) DO UPDATE SET secret=excluded.secret,last_attempt=0`).run(seal(id, key), id);
  } finally { db.close(); }
}

async function garminRequest(path: string, method: 'POST' | 'GET', authorization: string, diagnostics: GarminSyncStage): Promise<Response> {
  const stage = method === 'POST' ? 'token exchange' : 'weight lookup';
  diagnostics.stage = method === 'POST' ? 'token_exchange' : 'weight_lookup';
  delete diagnostics.upstreamStatus;
  let response: Response;
  try {
    response = await fetch(origin + path, {
      method, headers: { Authorization: authorization, Accept: method === 'POST' ? '*/*' : 'application/json' },
      signal: AbortSignal.timeout(15_000), redirect: 'error', cache: 'no-store',
    });
  } catch (error) {
    diagnostics.transportCode = garminTransportCode(error);
    throw new GarminPersonalError(`Could not reach Garmin during ${stage}. Try again later.`, 502);
  }
  diagnostics.upstreamStatus = response.status;
  if (response.status === 401 || response.status === 403) {
    throw new GarminPersonalError('Garmin rejected the key. Check it or replace it in Garmin Connect.', 422);
  }
  if (response.status === 429) throw new GarminPersonalError('Garmin is limiting requests. Try again later.', 429);
  if (!response.ok) throw new GarminPersonalError(`Garmin ${stage} failed (HTTP ${response.status}).`, 502);
  return response;
}

async function fetchWeights(key: string, diagnostics: GarminSyncStage) {
  const exchange = await garminRequest('/personalapitoken-service/personal-api/personal-api-key/token', 'POST', `ApiKey ${key}`, diagnostics);
  // Garmin's official client reads the response body as a raw JWT, not JSON.
  diagnostics.stage = 'token_decode';
  const token = tokenSchema.safeParse((await exchange.text().catch(() => '')).trim());
  if (!token.success) throw new GarminPersonalError('Garmin returned an unexpected token response.', 502);
  // Include the next UTC day so accounts ahead of UTC still receive today's reading.
  const now = new Date();
  const day = (offset: number) => new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
  const response = await garminRequest(`/weight-service/weight/all/${day(-7)}/${day(1)}`, 'GET', `Bearer ${token.data}`, diagnostics);
  diagnostics.stage = 'weight_decode';
  const parsed = weightsSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new GarminPersonalError('Garmin returned unexpected weight data. Nothing was imported.', 502);
  return parsed.data.map(row => ({
    id: `garmin:0${row.timestampGMT}`, date: row.calendarDate,
    weightKg: row.weight, recordedAt: new Date(row.timestampGMT).toISOString(),
  }));
}

export async function syncPersonalWeights(id: string, automatic = false): Promise<number> {
  const attempt = { attempt: randomUUID(), trigger: automatic ? 'scheduled' as const : 'manual' as const };
  const startedAt = performance.now();
  const elapsed = () => Math.round(performance.now() - startedAt);
  const diagnostics: GarminSyncStage = { stage: 'registry' };
  logGarminSync({ ...attempt, event: 'started' });
  let db: ReturnType<typeof openProfileRegistry> | undefined;
  try {
    db = openProfileRegistry();
    diagnostics.stage = 'claim';
    const now = Date.now();
    const row = db.prepare(`UPDATE garmin_personal SET last_attempt=? WHERE profile_id=? AND last_attempt<=?
      AND EXISTS (SELECT 1 FROM profiles WHERE id=? AND active=1) RETURNING secret`)
      .get(now, id, now - (automatic ? hour : 60_000), id);
    if (!row) {
      if (!personalStatus(id).connected) throw new GarminPersonalError('Save a Garmin Personal API key first.', 409);
      throw new GarminPersonalError('Sync recently ran or is in progress. Try again shortly.', 429);
    }
    const secret = String(row.secret);
    diagnostics.stage = 'read_saved_key';
    const weights = await fetchWeights(unseal(id, secret), diagnostics);
    diagnostics.stage = 'verify_connection';
    if (!db.prepare('SELECT 1 FROM garmin_personal WHERE profile_id=? AND secret=?').get(id, secret)) {
      throw new GarminPersonalError('Garmin connection changed. No readings were imported.', 409);
    }
    diagnostics.stage = 'import_weights';
    const imported = await withProfileDatabase(id, () => importGarminWeights(weights));
    diagnostics.stage = 'save_sync_status';
    db.prepare('UPDATE garmin_personal SET last_success=? WHERE profile_id=? AND secret=?').run(Date.now(), id, secret);
    logGarminSync({ ...attempt, event: 'succeeded', elapsedMs: elapsed() });
    return imported;
  } catch (error) {
    logGarminSync({ ...attempt, ...diagnostics, event: 'failed', elapsedMs: elapsed(), status: error instanceof GarminPersonalError ? error.status : 503 });
    throw error;
  } finally { db?.close(); }
}

export async function syncDueGarminProfiles() {
  if (!isProfileMode()) return;
  const db = openProfileRegistry();
  let ids: string[];
  try {
    ids = db.prepare(`SELECT g.profile_id FROM garmin_personal g JOIN profiles p ON p.id=g.profile_id
      WHERE p.active=1 AND g.last_attempt<=? ORDER BY g.last_attempt LIMIT 20`).all(Date.now() - hour).map(row => String(row.profile_id));
  } finally { db.close(); }
  for (const id of ids) {
    try { await syncPersonalWeights(id, true); }
    catch { /* A failure for one profile must not block the others or log credentials. */ }
  }
}
