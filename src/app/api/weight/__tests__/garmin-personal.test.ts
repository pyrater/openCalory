import fs from 'node:fs';
import { flushDiagnostics } from '@/lib/server-diagnostics';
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

it('logs manual and scheduled sync failures without recording credentials or provider content', async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'opencalory-personal-'));
  const log = path.join(directory, 'log.txt');
  vi.stubEnv('TURSO_DATABASE_URL', `file:${path.join(directory, 'db.sqlite')}`);
  vi.stubEnv('OPENCALORY_GARMIN_LOG_FILE', log);
  vi.stubEnv('PROFILE_MASTER_KEY', 'fixture-master');
  vi.stubEnv('OPENCALORY_PUBLIC_ORIGIN', '');
  getProfiles();
  const headers = { Origin: 'http://localhost', [PROFILE_HEADER]: 'owner', Cookie: `${SYNC_SESSION_COOKIE}=${createSession('owner')}` };
  const key = 'fixture-private-garmin-key';
  const token = 'fixture.private.signature';
  const privateBody = 'private-provider-content';
  const request = (body: object) => PATCH(new Request('http://localhost/api/weight/garmin/personal', {
    method: 'PATCH', headers, body: JSON.stringify(body),
  }));
  const fetch = vi.fn(async (url: string) => url.endsWith('/token')
    ? new Response(token) : new Response(privateBody, { status: 500 }));
  vi.stubGlobal('fetch', fetch);
  expect((await request({ action: 'save', key })).status).toBe(200);
  expect((await request({ action: 'sync' })).status).toBe(502);
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3_600_001);
  fetch.mockRejectedValueOnce(new Error(privateBody, { cause: { code: 'ENOTFOUND' } }));
  await syncDueGarminProfiles();

  expect(fs.existsSync(log)).toBe(false);
  flushDiagnostics();
  const text = fs.readFileSync(log, 'utf8');
  for (const value of [key, token, privateBody, headers.Cookie, 'owner']) expect(text).not.toContain(value);
  const allRows = text.trim().split('\n').map(line => JSON.parse(line));
  const rows = allRows.filter(row => row.component === 'garmin_sync');
  expect(allRows).toContainEqual(expect.objectContaining({ component: 'api', status: 502, requestId: rows[1].requestId }));
  expect(rows).toMatchObject([
    { trigger: 'manual', event: 'started' },
    { trigger: 'manual', event: 'failed', stage: 'weight_lookup', upstreamStatus: 500, status: 502 },
    { trigger: 'scheduled', event: 'started' },
    { trigger: 'scheduled', event: 'failed', stage: 'token_exchange', transportCode: 'ENOTFOUND', status: 502 },
  ]);
  expect(rows[0].attempt).toBe(rows[1].attempt);
  expect(rows[2].attempt).toBe(rows[3].attempt);
  expect(rows[0].attempt).not.toBe(rows[2].attempt);
  expect(fs.statSync(log).mode & 0o777).toBe(0o600);

  const full = '#'.repeat(1024 * 1024);
  fs.writeFileSync(log, full);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/token')
    ? new Response(token) : Response.json([])));
  expect((await request({ action: 'save', key })).status).toBe(200);
  expect((await request({ action: 'sync' })).status).toBe(200);
  flushDiagnostics();
  expect(fs.readFileSync(`${log}.1`, 'utf8')).toBe(full);
  expect(fs.readFileSync(log, 'utf8')).toContain('"event":"succeeded"');

  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const live = vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubEnv('OPENCALORY_GARMIN_LOG_FILE', directory);
  expect((await request({ action: 'save', key })).status).toBe(200);
  expect((await request({ action: 'sync' })).status).toBe(200);
  expect(live).toHaveBeenCalledWith(expect.stringContaining('"event":"succeeded"'));
  const liveCount = live.mock.calls.length;
  flushDiagnostics();
  expect(live).toHaveBeenCalledTimes(liveCount);
  expect(warn).toHaveBeenCalledWith('[diagnostics] file unavailable; events were already printed to stdout');
  expect(JSON.stringify(warn.mock.calls)).not.toContain(directory);
});
