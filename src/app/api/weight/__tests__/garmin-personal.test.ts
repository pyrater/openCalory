import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { GET, PATCH } from '../garmin/personal/route';
import { GET as read } from '@/app/api/db/sync/route';
import { createProfile, createSession, getProfiles } from '@/lib/auth/profile-registry';
import { syncDueGarminProfiles } from '@/lib/auth/garmin-personal';
import { PROFILE_HEADER, SYNC_SESSION_COOKIE } from '@/lib/auth/sync-auth';
import { applyTableMutation, resetServerDbForTests, withProfileDatabase } from '@/lib/db/server-db';

let directory: string;
afterEach(() => {
  resetServerDbForTests();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fs.rmSync(directory, { recursive: true, force: true });
});

it('saves a write-only Garmin key and imports only into the signed-in household profile', async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'opencalory-personal-'));
  vi.stubEnv('TURSO_DATABASE_URL', `file:${path.join(directory, 'db.sqlite')}`);
  vi.stubEnv('PROFILE_MASTER_KEY', 'fixture-master');
  vi.stubEnv('OPENCALORY_PUBLIC_ORIGIN', '');
  getProfiles();
  const member = createProfile('Member', 'fixture-member');
  const session = (id: string) => ({ [PROFILE_HEADER]: id, Cookie: `${SYNC_SESSION_COOKIE}=${createSession(id)}` });
  const owner = session('owner');
  const other = session(member.id);
  const key = 'fixture-personal-api-key';
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    expect(init.redirect).toBe('error');
    if (url.endsWith('/token')) {
      expect(new Headers(init.headers).get('Authorization')).toBe(`ApiKey ${key}`);
      expect(new Headers(init.headers).get('Accept')).toBe('*/*');
      return new Response(' fixture.header.signature\n', { headers: { 'Content-Type': 'text/plain' } });
    }
    expect(url).toMatch(/^https:\/\/personal\.connectapi\.garmin\.com\/weight-service\/weight\/all\//);
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer fixture.header.signature');
    return Response.json([{ calendarDate: '2026-06-30', timestampGMT: 1782882000000, weight: 81.35, bodyFat: 20 }]);
  });
  vi.stubGlobal('fetch', fetch);
  const request = (headers: Record<string, string>, body?: object, route = '/api/weight/garmin/personal') =>
    new Request(`http://localhost${route}`, { method: body ? 'PATCH' : 'GET', headers: { Origin: 'http://localhost', ...headers }, body: body && JSON.stringify(body) });
  const save = { action: 'save', key };
  expect((await PATCH(request({ ...other, [PROFILE_HEADER]: 'owner' }, save))).status).toBe(401);
  expect((await PATCH(request({ ...other, Origin: 'https://external.test' }, save))).status).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
  const saved = await PATCH(request(owner, save));
  expect(saved.status).toBe(200);
  expect(await saved.text()).not.toContain(key);
  expect(fs.readFileSync(path.join(directory, 'db.sqlite.profiles.sqlite')).includes(key)).toBe(false);
  expect(await (await GET(request(other))).json()).toMatchObject({ connected: false });
  expect(await (await PATCH(request(other, { action: 'sync' }))).json()).toMatchObject({ error: expect.any(String) });
  expect(await (await PATCH(request(owner, { action: 'sync' }))).json()).toMatchObject({ imported: 1 });
  const weights = async (headers: Record<string, string>) => (await (await read(request(headers, undefined, '/api/db/sync'))).json()).tables.weightLogs;
  expect(await weights(owner)).toMatchObject([{ weightKg: 81.35, date: '2026-06-30', source: 'garmin' }]);
  expect(await weights(other)).toEqual([]);
  fetch.mockClear();
  await syncDueGarminProfiles();
  expect(fetch).not.toHaveBeenCalled();
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3_600_001);
  await syncDueGarminProfiles();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(await weights(owner)).toHaveLength(1);

  expect(await (await PATCH(request(owner, { action: 'disconnect' }))).json()).toMatchObject({ connected: false });
  fetch.mockClear();
  await syncDueGarminProfiles();
  expect(fetch).not.toHaveBeenCalled();
  const retained = await weights(owner);
  expect(retained).toHaveLength(1);
  await withProfileDatabase('owner', () => applyTableMutation({ table: 'weightLogs', op: 'delete', keys: [retained[0].id] }));
  expect((await PATCH(request(owner, save))).status).toBe(200);
  expect(await (await PATCH(request(owner, { action: 'sync' }))).json()).toMatchObject({ imported: 0 });
  expect(await weights(owner)).toEqual([]);
});
