import crypto from 'node:crypto';
import { observeApi } from '@/lib/server-diagnostics';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import { profileForScopedShortcut, isProfileMode } from '@/lib/auth/profile-registry';
import { applyTableMutation, getAllCentralTables, recordShortcutSyncTimestamp, withProfileDatabase } from '@/lib/db/server-db';
import { KG_TO_LB, lbToKg } from '@/lib/nutrition/unit-conversion';
import type { WeightLogEntry } from '@/types/nutrition';

export const dynamic = 'force-dynamic';
const out = (body: object, status = 200) => NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
const schema = z.strictObject({
  weight_kg: z.union([z.number(), z.string()]).optional(), weightKg: z.union([z.number(), z.string()]).optional(),
  weight_lb: z.union([z.number(), z.string()]).optional(), weightLb: z.union([z.number(), z.string()]).optional(),
  date: z.string().optional(), recorded_at: z.string().optional(), recordedAt: z.string().optional(),
  timezone: z.string().optional(), tz: z.string().optional(), note: z.string().max(280).optional(),
});
function tokenFrom(request: Request): string | null {
  const match = /^Bearer\s+([^\s]+)$/i.exec(request.headers.get('authorization')?.trim() ?? '');
  return match?.[1] ?? null;
}
function numberValue(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function validDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  return date.getUTCFullYear() === +match[1] && date.getUTCMonth() + 1 === +match[2] && date.getUTCDate() === +match[3];
}
function dayInZone(zone: string): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const get = (type: string) => parts.find(part => part.type === type)?.value;
    const year = get('year'), month = get('month'), day = get('day');
    return year && month && day ? `${year}-${month}-${day}` : null;
  } catch { return null; }
}
async function postHandler(request: Request) {
  const token = tokenFrom(request);
  const profile = token && isProfileMode() ? profileForScopedShortcut(token) : null;
  if (isProfileMode() ? !profile : !token || !process.env.SHORTCUT_API_KEY?.trim() || !safeSecret(token, process.env.SHORTCUT_API_KEY.trim())) return out({ error: 'Unauthorized' }, 401);
  let raw: unknown;
  try { raw = await request.json(); } catch { return out({ error: 'Invalid JSON request body.' }, 400); }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return out({ error: 'Invalid request payload.' }, 400);
  const body = parsed.data;
  const rawKg = body.weight_kg ?? body.weightKg;
  const rawLb = body.weight_lb ?? body.weightLb;
  if (rawKg == null && rawLb == null) return out({ error: 'Provide weight_kg or weight_lb.' }, 400);
  const kg = rawKg != null ? numberValue(rawKg) : (() => { const lbs = numberValue(rawLb); return lbs == null ? null : lbToKg(lbs); })();
  if (kg == null || kg < 20 || kg > 400) return out({ error: 'Weight must be a finite value from 20 to 400 kg.' }, 400);
  const now = new Date();
  const zone = (body.tz ?? body.timezone ?? 'UTC').trim();
  const today = dayInZone(zone);
  if (!today) return out({ error: 'Invalid IANA timezone.' }, 400);
  const date = body.date?.trim() || today;
  if (!validDate(date)) return out({ error: 'Invalid date. Expected YYYY-MM-DD.' }, 400);
  const rawRecordedAt = body.recorded_at ?? body.recordedAt;
  const timestamp = rawRecordedAt ? new Date(rawRecordedAt) : new Date(date === today ? now : `${date}T12:00:00.000Z`);
  if (!Number.isFinite(timestamp.getTime())) return out({ error: 'Invalid recorded_at timestamp.' }, 400);
  const id = `w_apple_health_${date}`;
  const save = async () => {
    const all = await getAllCentralTables();
    const existing = all.tables.weightLogs.find(row => row.id === id);
    if (existing && existing.source !== 'apple_health') return out({ error: 'Import ID conflicts with an existing non-Apple Health weigh-in.' }, 409);
    const weightKg = Number(kg.toFixed(2));
    const entry: WeightLogEntry = { id, date, weightKg, ...(body.note?.trim() ? { note: body.note.trim() } : {}), source: 'apple_health', recordedAt: timestamp.toISOString(), createdAt: existing?.createdAt ?? now.getTime(), updatedAt: now.getTime() };
    await applyTableMutation({ table: 'weightLogs', op: 'put', values: [entry] });
    await recordShortcutSyncTimestamp(now.toISOString());
    return out({ ok: true, id, date, weight_kg: weightKg, weight_lb: Number((weightKg * KG_TO_LB).toFixed(2)), recorded_at: entry.recordedAt, source: 'apple_health' });
  };
  try { return profile ? await withProfileDatabase(profile.id, save) : await save(); }
  catch { return out({ error: 'Failed to save imported weigh-in.' }, 500); }
}
function safeSecret(candidate: string, secret: string): boolean {
  const a = crypto.createHmac('sha256', secret).update(candidate).digest();
  const b = crypto.createHmac('sha256', secret).update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}
export const POST = observeApi('weight', postHandler);
