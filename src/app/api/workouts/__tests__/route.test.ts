// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, expect, it, vi } from 'vitest';
import { createProfile, createSession, getProfiles } from '@/lib/auth/profile-registry';
import { PROFILE_HEADER, SYNC_SESSION_COOKIE } from '@/lib/auth/sync-auth';
import { resetServerDbForTests } from '@/lib/db/server-db';
import { GET, PUT } from '../route';
import { POST } from '../garmin/route';
import { setPersonalKey } from '@/lib/auth/garmin-personal';
import { cardioSpeedMph, estimateWorkoutCalories, inferWorkoutMet, resolveWorkoutMet } from '@/lib/workouts/activity-catalog';
import { manualWorkoutSchema } from '@/lib/workouts/model';

let directory: string | undefined;
afterEach(() => {
  resetServerDbForTests();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (directory) rmSync(directory, { recursive: true, force: true });
});

it('estimates pace and METs, respects calorie overrides, and accepts additive workout metrics', () => {
  const mph = cardioSpeedMph(2 * 1.609344, 23);
  expect(mph).toBeCloseTo(5.217, 2);
  expect(resolveWorkoutMet('cardio', 'Running', mph)).toBe(8.5);
  expect(resolveWorkoutMet('cardio', 'Indoor rowing', undefined, 225)).toBe(14);
  expect(resolveWorkoutMet('cardio', 'custom unknown')).toBe(3);
  expect(inferWorkoutMet(200, 30, 70)).toBe(5.4);
  expect(estimateWorkoutCalories(5, 30, 70, 222)).toBe(222);
  expect(estimateWorkoutCalories(5, 30, 70)).toBe(184);
  expect(manualWorkoutSchema.safeParse({ id: 'metrics', date: '2026-11-30', name: 'Row', source: 'manual', kind: 'cardio', durationMinutes: 23,
    activityName: 'Indoor rowing', distanceKm: 3, speedMph: mph, averageWatts: 225, resistance: 4, met: 10, caloriesOverride: 222 }).success).toBe(true);
  expect(manualWorkoutSchema.safeParse({ id: 'bad-metrics', date: '2026-11-30', name: 'Row', source: 'manual', kind: 'cardio', durationMinutes: 23, averageWatts: -1 }).success).toBe(false);
});

it('persists only validated workout edits for the bound profile', async () => {
  directory = mkdtempSync(join(tmpdir(), 'openCalory-workouts-'));
  vi.stubEnv('TURSO_DATABASE_URL', `file:${join(directory, 'db.sqlite')}`);
  vi.stubEnv('PROFILE_MASTER_KEY', 'fixture-master');
  vi.stubEnv('OPENCALORY_PUBLIC_ORIGIN', '');
  getProfiles();
  const member = createProfile('Member', 'fixture-member');
  const sessions = new Map(['owner', member.id].map(id => [id, createSession(id)]));
  const req = (id: string, body?: object, boundId = id, origin = 'http://localhost') => new Request('http://localhost/api/workouts', {
    method: body ? 'PUT' : 'GET',
    headers: { Origin: origin, [PROFILE_HEADER]: boundId, Cookie: `${SYNC_SESSION_COOKIE}=${sessions.get(id)}` },
    body: body && JSON.stringify(body),
  });
  const cardio = { id: 'walk-1', name: 'Walking', date: '2026-11-30', source: 'manual', kind: 'cardio', durationMinutes: 25 };
  const strength = { id: 'lift-1', name: 'Deadlift', date: '2026-11-30', source: 'manual', kind: 'strength', sets: 3, reps: 5, weightKg: 75 };
  const write = { workouts: [cardio, strength], deletedIds: [] };
  expect((await PUT(req(member.id, write, 'owner'))).status).toBe(401);
  expect((await PUT(req('owner', write, 'owner', 'https://untrusted.test'))).status).toBe(403);
  expect((await PUT(req('owner', { ...write, workouts: [{ ...strength, sets: 0 }] }))).status).toBe(400);
  expect((await PUT(req('owner', { ...write, workouts: [{ ...cardio, source: 'garmin' }] }))).status).toBe(400);
  expect((await PUT(req('owner', write))).status).toBe(200);
  expect((await PUT(req('owner', write))).status).toBe(200);
  const listed = (await (await GET(req('owner'))).json()).workouts;
  expect(listed).toHaveLength(2);
  expect(listed).toEqual(expect.arrayContaining([cardio, strength]));
  expect((await (await GET(req(member.id))).json()).workouts).toEqual([]);
  const edited = { ...cardio, durationMinutes: 30 };
  expect((await PUT(req('owner', { workouts: [edited], deletedIds: [strength.id] }))).status).toBe(200);
  expect(await (await GET(req('owner'))).json()).toEqual({ workouts: [edited], garminConnected: false });
});

it('imports paged Garmin activities for only the connected profile without duplicates', async () => {
  directory = mkdtempSync(join(tmpdir(), 'openCalory-activities-'));
  vi.stubEnv('TURSO_DATABASE_URL', `file:${join(directory, 'db.sqlite')}`);
  vi.stubEnv('PROFILE_MASTER_KEY', 'fixture-master');
  vi.stubEnv('OPENCALORY_PUBLIC_ORIGIN', '');
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-30T12:00:00Z'));
  getProfiles();
  const member = createProfile('Member', 'fixture-member');
  const sessions = new Map(['owner', member.id].map(id => [id, createSession(id)]));
  const req = (id: string, method: 'POST' | 'GET') => new Request('http://localhost/api/workouts' + (method === 'POST' ? '/garmin' : ''), {
    method, headers: { Origin: 'http://localhost', [PROFILE_HEADER]: id, Cookie: `${SYNC_SESSION_COOKIE}=${sessions.get(id)}` },
  });
  setPersonalKey('owner', 'fixture-private-garmin-key');
  const rows = Array.from({ length: 50 }, (_, i) => ({
    activityId: i + 1, activityName: 'Evening walk', activityType: { typeKey: 'walking' },
    startTimeLocal: '2026-11-28 23:50:00', startTimeGMT: '2026-11-29 06:50:00', duration: 1800, distance: 2400, calories: 170,
  }));
  const provider = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/token')) {
      expect(new Headers(init.headers).get('Authorization')).toBe('ApiKey fixture-private-garmin-key');
      return new Response('fixture.header.signature');
    }
    const parsed = new URL(url);
    expect(parsed.pathname).toBe('/activitylist-service/activities/search/activities');
    expect(parsed.searchParams.get('excludeChildren')).toBe('true');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer fixture.header.signature');
    return Response.json(parsed.searchParams.get('start') === '0' ? rows : [rows[0], {
      activityId: 51, activityName: 'Gym', startTimeLocal: '2026-11-29 08:00:00', activityType: { typeKey: 'strength_training' },
    }]);
  });
  vi.stubGlobal('fetch', provider);
  expect((await POST(req(member.id, 'POST'))).status).toBe(409);
  expect(provider).not.toHaveBeenCalled();
  const result = await (await POST(req('owner', 'POST'))).json();
  expect(result.imported).toBe(51);
  expect(result.workouts[0]).toMatchObject({ source: 'garmin', kind: 'strength' });
  expect(result.workouts.find((item: { id: string }) => item.id === 'garmin-1')).toMatchObject({
    date: '2026-11-28', durationMinutes: 30, distanceKm: 2.4, calories: 170,
  });
  expect(await (await POST(req('owner', 'POST'))).json()).toMatchObject({ imported: 0 });
  expect((await (await GET(req(member.id, 'GET'))).json()).workouts).toEqual([]);
  setPersonalKey('owner', null);
  expect((await POST(req('owner', 'POST'))).status).toBe(409);
  expect((await (await GET(req('owner', 'GET'))).json()).workouts).toHaveLength(51);
});
