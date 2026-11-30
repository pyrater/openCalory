import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { linkSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { isProfileMode, openProfileRegistry, ownerDatabasePath } from './profile-registry';
import { importGarminWeights, withProfileDatabase } from '@/lib/db/server-db';
import { decodeGarminActivities, garminActivityPageSize } from '@/lib/workouts/garmin-activity';
import type { GarminWorkout } from '@/lib/workouts/model';
import { importGarminWorkouts } from '@/lib/workouts/storage';
import { garminTransportCode, logGarminSync, type GarminSyncStage } from './garmin-log';

const origin = 'https://personal.connectapi.garmin.com';
const hour = 3_600_000;
const dayMs = 24 * hour;
// The scheduler wakes every minute, but profiles only receive one successful
// automatic pull per day. A failed pull retries after a bounded delay.
const automaticInterval = dayMs;
const automaticFailureRetry = hour;
const pageDays = 365;
const overlapDays = 7;
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);
const shiftDay = (date: string, days: number) => dayOf(Date.parse(date) + days * dayMs);
const tokenSchema = z.string().max(8192).regex(/^[\w-]+\.[\w-]+\.[\w-]+$/);
const gramsPerKg = 1000;
// The Personal API documents kilograms. Connect range clients also normalize the
// same endpoint's number from grams. Accept only non-overlapping wire bands.
const garminWeightKg = z.number().transform(value => value >= gramsPerKg ? value / gramsPerKg : value)
  .pipe(z.number().min(1).max(500));
const zonedTimestamp = z.iso.datetime({ offset: true });
const maxTimestampMs = 1e14;
// Normalize explicit encodings to the same millisecond ID used by existing imports.
// Do not substitute Garmin's user-local `date` for a missing GMT timestamp.
const garminTimestamp = z.preprocess(value => {
  if (typeof value === 'string') {
    if (/^[0-9]{1,15}$/.test(value)) value = Number(value);
    else if (zonedTimestamp.safeParse(value).success) value = Date.parse(value);
  }
  return typeof value === 'number' && value > 0 && value <= maxTimestampMs ? Math.trunc(value) : value;
}, z.number().int().positive().max(maxTimestampMs));
const weightSchema = z.object({
  calendarDate: z.iso.date(), timestampGMT: garminTimestamp.nullable(), weight: garminWeightKg,
  samplePk: z.unknown().optional(),
});
const rangeSchema = z.object({
  dailyWeightSummaries: z.array(z.object({
    summaryDate: z.iso.date(), numOfWeightEntries: z.number().int().nonnegative().optional(),
    allWeightMetrics: z.array(weightSchema).max(2000).nullish(), latestWeight: z.unknown().optional(),
  })).max(pageDays),
  previousDateWeight: z.object({ calendarDate: z.iso.date() }).nullish(),
});
type Reading = Parameters<typeof importGarminWeights>[0][number];
const activeSyncs = new Set<string>();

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
    else {
      const secret = seal(id, key);
      db.exec('BEGIN IMMEDIATE');
      db.prepare(`INSERT INTO garmin_personal(profile_id,secret)
        SELECT id,? FROM profiles WHERE id=? AND active=1
        ON CONFLICT(profile_id) DO UPDATE SET secret=excluded.secret,last_attempt=0,last_success=NULL`).run(secret, id);
      db.prepare('DELETE FROM garmin_weight_cursor WHERE profile_id=?').run(id);
      db.exec('COMMIT');
    }
  } finally { db.close(); }
}

async function garminRequest(path: string, method: 'POST' | 'GET', authorization: string, diagnostics: GarminSyncStage): Promise<Response> {
  const activity = path.startsWith('/activitylist-service/');
  const stage = method === 'POST' ? 'token exchange' : activity ? 'activity lookup' : 'weight lookup';
  diagnostics.stage = method === 'POST' ? 'token_exchange' : activity ? 'activity_lookup' : 'weight_lookup';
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

async function exchangeToken(key: string, diagnostics: GarminSyncStage) {
  const exchange = await garminRequest('/personalapitoken-service/personal-api/personal-api-key/token', 'POST', `ApiKey ${key}`, diagnostics);
  // Garmin's official client reads the response body as a raw JWT, not JSON.
  diagnostics.stage = 'token_decode';
  const token = tokenSchema.safeParse((await exchange.text().catch(() => '')).trim());
  if (!token.success) throw new GarminPersonalError('Garmin returned an unexpected token response.', 502);
  return token.data;
}

function timestampShape(value: unknown): NonNullable<GarminSyncStage['timestampShape']> {
  if (value === undefined) return 'missing';
  if (value === null) return 'null';
  if (typeof value === 'number') return 'number';
  if (typeof value !== 'string') return 'other_type';
  if (/^\d+$/.test(value)) return 'digit_string';
  if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value)) return 'other_string';
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? 'datetime_with_zone' : 'datetime_without_zone';
}

async function fetchWeightPage(token: string, start: string, end: string, diagnostics: GarminSyncStage) {
  const response = await garminRequest(`/weight-service/weight/range/${start}/${end}?includeAll=true`, 'GET', `Bearer ${token}`, diagnostics);
  diagnostics.stage = 'weight_decode';
  const decodeError = (reason: NonNullable<GarminSyncStage['decodeReason']>): never => {
    diagnostics.decodeReason = reason;
    throw new GarminPersonalError('Garmin returned unexpected weight data. Nothing was imported.', 502);
  };
  const payload: unknown = await response.json().catch((error: unknown) => {
    if (error instanceof SyntaxError) return decodeError('not_json');
    diagnostics.transportCode = garminTransportCode(error);
    return decodeError('body_read_failed');
  });
  const invalid = (issue: z.core.$ZodIssue | undefined, input: unknown) => {
    const field = issue?.path.at(-1);
    if (field === 'calendarDate') return decodeError('calendar_date');
    if (field === 'timestampGMT') {
      const value = issue?.path.reduce<unknown>((parent, key) =>
        parent !== null && typeof parent === 'object' && Object.hasOwn(parent, key)
          ? (parent as Record<PropertyKey, unknown>)[key] : undefined, input);
      diagnostics.timestampShape = timestampShape(value);
      return decodeError('timestamp');
    }
    if (field === 'weight') return decodeError(issue?.code === 'too_big' ? 'weight_above_kg_range' : 'weight_invalid');
    return decodeError(field === 'dailyWeightSummaries' || !issue?.path.length ? 'range_shape' : 'invalid_row');
  };
  const parsed = rangeSchema.safeParse(payload);
  if (!parsed.success) return invalid(parsed.error.issues[0], payload);
  const rows: Reading[] = [];
  const dateOnlyOccurrences = new Map<string, number>();
  for (const summary of parsed.data.dailyWeightSummaries) {
    if (summary.summaryDate < start || summary.summaryDate > end) return decodeError('range_shape');
    let weights = summary.allWeightMetrics ?? [];
    if (!weights.length && summary.numOfWeightEntries === 1) {
      const latest = weightSchema.safeParse(summary.latestWeight);
      if (!latest.success) return invalid(latest.error.issues[0], summary.latestWeight);
      weights = [latest.data];
    }
    if ((summary.numOfWeightEntries !== undefined && weights.length !== summary.numOfWeightEntries)
        || (!weights.length && summary.numOfWeightEntries !== 0)) return decodeError('incomplete_day');
    for (const row of weights) {
      if (row.calendarDate !== summary.summaryDate) return decodeError('calendar_date');
      let id: string;
      let recordedAt: string;
      if (row.timestampGMT !== null) {
        id = `garmin:0${row.timestampGMT}`;
        recordedAt = new Date(row.timestampGMT).toISOString();
      } else {
        // Garmin can return a real weigh-in without a UTC instant. Keep the
        // known calendar day, not a guessed timezone or invented time of day.
        recordedAt = row.calendarDate;
        if (typeof row.samplePk === 'number' && Number.isSafeInteger(row.samplePk) && row.samplePk > 0) {
          id = `garmin:sample:${row.samplePk}`;
        } else {
          const fingerprint = createHash('sha256').update(`${row.calendarDate}:${row.weight}`).digest('hex');
          const occurrence = (dateOnlyOccurrences.get(fingerprint) ?? 0) + 1;
          dateOnlyOccurrences.set(fingerprint, occurrence);
          id = `garmin:date-only:${fingerprint}:${occurrence}`;
        }
      }
      rows.push({ id, date: row.calendarDate, weightKg: row.weight, recordedAt });
    }
  }
  const previous = parsed.data.previousDateWeight?.calendarDate;
  if (previous && previous >= start) return decodeError('range_shape');
  return { rows, previous };
}

async function fetchWeights(key: string, today: string, cursor: string | undefined, diagnostics: GarminSyncStage) {
  const token = await exchangeToken(key, diagnostics);
  const lower = cursor ? shiftDay(cursor < today ? cursor : today, -overlapDays) : undefined;
  const readings = new Map<string, Reading>();
  // Include tomorrow UTC for accounts already on the next local calendar day.
  let end = shiftDay(today, 1);
  for (let page = 0; page < 100; page++) {
    const windowStart = shiftDay(end, 1 - pageDays);
    const start = lower && lower > windowStart ? lower : windowStart;
    const { rows, previous } = await fetchWeightPage(token, start, end, diagnostics);
    for (const row of rows) readings.set(row.id, row);
    if (readings.size > 50_000) break;
    // Adjacent weights are pointers only, never imported outside their requested window.
    if (lower) {
      if (start === lower) return [...readings.values()];
      end = shiftDay(start, -1);
    } else {
      if (!previous) return [...readings.values()];
      end = previous;
    }
  }
  diagnostics.decodeReason = 'history_limit';
  throw new GarminPersonalError('Garmin history exceeded the sync safety limit. Nothing was imported.', 502);
}

const activeActivitySyncs = new Set<string>();

export async function syncPersonalActivities(id: string, stillAuthorized: () => boolean): Promise<number> {
  if (activeActivitySyncs.has(id)) throw new GarminPersonalError('Garmin workout sync is already in progress.', 429);
  const db = openProfileRegistry();
  activeActivitySyncs.add(id);
  try {
    const row = db.prepare('SELECT secret FROM garmin_personal WHERE profile_id=?').get(id);
    if (!row) throw new GarminPersonalError('Connect your Garmin Personal API key in Settings first.', 409);
    const secret = String(row.secret);
    const diagnostics: GarminSyncStage = { stage: 'read_saved_key' };
    const token = await exchangeToken(unseal(id, secret), diagnostics);
    const today = dayOf(Date.now());
    const startDate = shiftDay(today, -89);
    const endDate = shiftDay(today, 1);
    const workouts = new Map<string, GarminWorkout>();
    for (let page = 0; page < 20; page++) {
      const query = new URLSearchParams({ start: String(page * garminActivityPageSize), limit: String(garminActivityPageSize), startDate, endDate, excludeChildren: 'true' });
      const response = await garminRequest(`/activitylist-service/activities/search/activities?${query}`, 'GET', `Bearer ${token}`, diagnostics);
      const rows = decodeGarminActivities(await response.json().catch(() => null));
      if (!rows || rows.some(workout => workout.date < startDate || workout.date > endDate)) {
        throw new GarminPersonalError('Garmin returned unexpected activity data. No workouts were imported.', 502);
      }
      for (const workout of rows) workouts.set(workout.id, workout);
      if (rows.length < garminActivityPageSize) {
        return await withProfileDatabase(id, async () => {
          if (!stillAuthorized() || !db.prepare('SELECT 1 FROM garmin_personal WHERE profile_id=? AND secret=?').get(id, secret)) {
            throw new GarminPersonalError('Your profile or Garmin connection changed. No workouts were imported.', 409);
          }
          return importGarminWorkouts([...workouts.values()]);
        });
      }
    }
    throw new GarminPersonalError('Garmin activity history exceeded the sync limit. No workouts were imported.', 502);
  } finally {
    db.close();
    activeActivitySyncs.delete(id);
  }
}

export async function syncPersonalWeights(id: string, automatic = false): Promise<number> {
  const attempt = { attempt: randomUUID(), trigger: automatic ? 'scheduled' as const : 'manual' as const };
  const startedAt = performance.now();
  const elapsed = () => Math.round(performance.now() - startedAt);
  const diagnostics: GarminSyncStage = { stage: 'registry' };
  logGarminSync({ ...attempt, event: 'started' });
  let db: ReturnType<typeof openProfileRegistry> | undefined;
  let held = false;
  try {
    db = openProfileRegistry();
    diagnostics.stage = 'claim';
    if (activeSyncs.has(id)) throw new GarminPersonalError('Garmin sync is already in progress.', 429);
    activeSyncs.add(id);
    held = true;
    const now = Date.now();
    const cursor = db.prepare('SELECT synced_day FROM garmin_weight_cursor WHERE profile_id=?').get(id)?.synced_day;
    if (automatic && typeof cursor !== 'string') return 0;
    const row = db.prepare(`UPDATE garmin_personal SET last_attempt=? WHERE profile_id=?
      AND (last_attempt=0 OR last_attempt<=?)
      AND EXISTS (SELECT 1 FROM profiles WHERE id=? AND active=1) RETURNING secret`)
      .get(now, id, now - (automatic ? hour : 60_000), id);
    if (!row) {
      if (!personalStatus(id).connected) throw new GarminPersonalError('Save a Garmin Personal API key first.', 409);
      throw new GarminPersonalError('Sync recently ran or is in progress. Try again shortly.', 429);
    }
    const secret = String(row.secret);
    diagnostics.stage = 'read_saved_key';
    const today = dayOf(now);
    const weights = await fetchWeights(unseal(id, secret), today, automatic ? String(cursor) : undefined, diagnostics);
    diagnostics.stage = 'verify_connection';
    if (!db.prepare('SELECT 1 FROM garmin_personal WHERE profile_id=? AND secret=?').get(id, secret)) {
      throw new GarminPersonalError('Garmin connection changed. No readings were imported.', 409);
    }
    diagnostics.stage = 'import_weights';
    const imported = await withProfileDatabase(id, () => importGarminWeights(weights));
    diagnostics.stage = 'save_sync_status';
    db.exec('BEGIN IMMEDIATE');
    const updated = db.prepare('UPDATE garmin_personal SET last_success=? WHERE profile_id=? AND secret=?').run(Date.now(), id, secret);
    if (updated.changes) {
      db.prepare(`INSERT INTO garmin_weight_cursor(profile_id,synced_day) VALUES(?,?)
        ON CONFLICT(profile_id) DO UPDATE SET synced_day=excluded.synced_day`).run(id, today);
    }
    db.exec('COMMIT');
    logGarminSync({ ...attempt, event: 'succeeded', elapsedMs: elapsed() });
    return imported;
  } catch (error) {
    logGarminSync({ ...attempt, ...diagnostics, event: 'failed', elapsedMs: elapsed(), status: error instanceof GarminPersonalError ? error.status : 503 });
    throw error;
  } finally {
    if (held) activeSyncs.delete(id);
    db?.close();
  }
}

export async function syncDueGarminProfiles() {
  if (!isProfileMode()) return;
  const db = openProfileRegistry();
  let ids: string[];
  try {
    const now = Date.now();
    ids = db.prepare(`SELECT g.profile_id FROM garmin_personal g JOIN profiles p ON p.id=g.profile_id
      JOIN garmin_weight_cursor c ON c.profile_id=g.profile_id
      WHERE p.active=1 AND g.last_attempt<=?
        AND CASE WHEN g.last_attempt>COALESCE(g.last_success,0)
          THEN g.last_attempt<=?
          ELSE COALESCE(g.last_success,0)<=?
        END
      ORDER BY g.last_attempt LIMIT 20`)
      .all(now - automaticFailureRetry, now - automaticFailureRetry, now - automaticInterval)
      .map(row => String(row.profile_id));
  } finally { db.close(); }
  for (const id of ids) {
    try { await syncPersonalWeights(id, true); }
    catch { /* A failure for one profile must not block the others or log credentials. */ }
  }
}
