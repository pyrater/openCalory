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
const fixtureWeight = { calendarDate: '2026-06-30', timestampGMT: 1782882000000, weight: 81_350.125 };
const fixtureRange = (row: object = fixtureWeight) => ({ dailyWeightSummaries: [{ summaryDate: '2026-06-30', numOfWeightEntries: 1, allWeightMetrics: [row] }] });
afterEach(() => {
  resetServerDbForTests();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fs.rmSync(directory, { recursive: true, force: true });
});

it('saves a write-only Garmin key and imports only into the signed-in household profile', async () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-07-01T12:00:00Z'));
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
    expect(url).toMatch(/^https:\/\/personal\.connectapi\.garmin\.com\/weight-service\/weight\/range\/.*\?includeAll=true$/);
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer fixture.header.signature');
    return Response.json(fixtureRange({ ...fixtureWeight, bodyFat: 20 }));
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
  expect(await weights(owner)).toMatchObject([{ weightKg: 81.350125, date: '2026-06-30', source: 'garmin' }]);
  expect(await weights(other)).toEqual([]);
  fetch.mockClear();
  await syncDueGarminProfiles();
  expect(fetch).not.toHaveBeenCalled();
  clock.mockReturnValue(Date.parse('2026-07-02T12:00:01Z'));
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
  fetch.mockResolvedValueOnce(new Response(token)).mockResolvedValueOnce(Response.json({ dailyWeightSummaries: [] }));
  expect((await request({ action: 'sync' })).status).toBe(200);
  vi.stubEnv('OPENCALORY_GARMIN_LOG_FILE', log);
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_001);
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
    ? new Response(token) : Response.json({ dailyWeightSummaries: [] })));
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

it.each(['1782882000000', '2026-07-01T05:00:00.000Z', '2026-07-01T01:00:00-04:00', 1782882000000.125])(
  'imports equivalent GMT timestamp encodings under the original reading ID (%s)', async (timestampGMT) => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'opencalory-personal-'));
    vi.stubEnv('TURSO_DATABASE_URL', `file:${path.join(directory, 'db.sqlite')}`);
    vi.stubEnv('PROFILE_MASTER_KEY', 'fixture-master');
    vi.stubEnv('OPENCALORY_PUBLIC_ORIGIN', '');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-07-01T12:00:00Z'));
    getProfiles();
    const headers = { Origin: 'http://localhost', [PROFILE_HEADER]: 'owner', Cookie: `${SYNC_SESSION_COOKIE}=${createSession('owner')}` };
    const patch = (body: object) => PATCH(new Request('http://localhost/api/weight/garmin/personal', {
      method: 'PATCH', headers, body: JSON.stringify(body),
    }));
    let wireTimestamp: string | number = timestampGMT;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/token')
      ? new Response('fixture.private.signature') : Response.json(fixtureRange({ ...fixtureWeight, timestampGMT: wireTimestamp }))));
    expect((await patch({ action: 'save', key: 'fixture-private-garmin-key' })).status).toBe(200);
    const imported = await patch({ action: 'sync' });
    expect(imported.status).toBe(200);
    expect(await imported.json()).toMatchObject({ imported: 1 });
    clock.mockReturnValue(Date.now() + 60_001);
    wireTimestamp = fixtureWeight.timestampGMT;
    expect(await (await patch({ action: 'sync' })).json()).toMatchObject({ imported: 0 });
    const snapshot = await read(new Request('http://localhost/api/db/sync', { headers }));
    expect((await snapshot.json()).tables.weightLogs).toMatchObject([
      { id: 'garmin:01782882000000', date: '2026-06-30', recordedAt: '2026-07-01T05:00:00.000Z', source: 'garmin' },
    ]);
  },
);

it.each([
  ['not_json', 'private non-JSON body'],
  ['range_shape', '{"privateField":"private provider data"}'],
  ['calendar_date', JSON.stringify(fixtureRange({ ...fixtureWeight, calendarDate: 'private date' }))],
  ['timestamp', JSON.stringify(fixtureRange({ ...fixtureWeight, timestampGMT: 'private timestamp' })), 'other_string'],
  ['timestamp', JSON.stringify(fixtureRange({ ...fixtureWeight, timestampGMT: '2026-06-30T21:00:00' })), 'datetime_without_zone'],
  ['timestamp', JSON.stringify(fixtureRange({ ...fixtureWeight, timestampGMT: '2026-02-30T21:00:00Z' })), 'datetime_with_zone'],

  ['timestamp', JSON.stringify({ dailyWeightSummaries: [{ summaryDate: '2026-06-30', numOfWeightEntries: 1, latestWeight: { calendarDate: '2026-06-30', weight: 81 } }] }), 'missing'],
  ['weight_above_kg_range', JSON.stringify(fixtureRange({ ...fixtureWeight, weight: 750.123 }))],
  ['weight_above_kg_range', JSON.stringify(fixtureRange({ ...fixtureWeight, weight: 500_001.123 }))],
  ['weight_invalid', JSON.stringify(fixtureRange({ ...fixtureWeight, weight: 'private weight' }))],
])('classifies a 200 Garmin decode failure as %s without logging values or importing', async (decodeReason, body, timestampShape?: string) => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'opencalory-personal-'));
  vi.stubEnv('TURSO_DATABASE_URL', `file:${path.join(directory, 'db.sqlite')}`);
  vi.stubEnv('OPENCALORY_LOG_FILE', path.join(directory, 'log.txt'));
  vi.stubEnv('PROFILE_MASTER_KEY', 'fixture-master');
  vi.stubEnv('OPENCALORY_PUBLIC_ORIGIN', '');
  getProfiles();
  const headers = { Origin: 'http://localhost', [PROFILE_HEADER]: 'owner', Cookie: `${SYNC_SESSION_COOKIE}=${createSession('owner')}` };
  const patch = (body: object) => PATCH(new Request('http://localhost/api/weight/garmin/personal', {
    method: 'PATCH', headers, body: JSON.stringify(body),
  }));
  const live = vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/token')
    ? new Response('fixture.private.signature') : new Response(body)));
  expect((await patch({ action: 'save', key: 'fixture-private-garmin-key' })).status).toBe(200);
  expect((await patch({ action: 'sync' })).status).toBe(502);
  expect((await patch({ action: 'sync' })).status).toBe(429);
  flushDiagnostics();
  const text = fs.readFileSync(path.join(directory, 'log.txt'), 'utf8');
  expect(text.trim().split('\n').map(line => JSON.parse(line))).toContainEqual(expect.objectContaining({
    stage: 'weight_decode', upstreamStatus: 200, decodeReason, ...(timestampShape && { timestampShape }),
  }));
  const terminal = live.mock.calls.flat().join('\n');
  expect(terminal).toContain(`"decodeReason":"${decodeReason}"`);
  for (const value of ['private', '750.123', '500001.123', '81350.125', '1782882000000', '2026-06-30', '2026-02-30']) {
    expect(text).not.toContain(value);
    expect(terminal).not.toContain(value);
  }
  const snapshot = await read(new Request('http://localhost/api/db/sync', { headers }));
  expect((await snapshot.json()).tables.weightLogs).toEqual([]);
});

it('backfills sparse history, then catches up from its checkpoint without importing adjacent weights or duplicates', async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'opencalory-personal-'));
  vi.stubEnv('TURSO_DATABASE_URL', `file:${path.join(directory, 'db.sqlite')}`);
  vi.stubEnv('PROFILE_MASTER_KEY', 'fixture-master');
  vi.stubEnv('OPENCALORY_PUBLIC_ORIGIN', '');
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-07-01T12:00:00Z'));
  getProfiles();
  const headers = { Origin: 'http://localhost', [PROFILE_HEADER]: 'owner', Cookie: `${SYNC_SESSION_COOKIE}=${createSession('owner')}` };
  const patch = (body: object) => PATCH(new Request('http://localhost/api/weight/garmin/personal', {
    method: 'PATCH', headers, body: JSON.stringify(body),
  }));
  const weights = async () => (await (await read(new Request('http://localhost/api/db/sync', { headers }))).json()).tables.weightLogs;
  const makeReading = (date: string, hour: number, weight: number) => ({
    calendarDate: date, timestampGMT: Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00Z`), weight,
  });
  const old = { ...makeReading('2023-05-01', 1, 85_000), timestampGMT: null, samplePk: 12345 };
  const recent = makeReading('2026-06-30', 1, 82_000);
  const sameDay = { ...makeReading('2026-06-30', 2, 81.5), timestampGMT: null };
  const late = makeReading('2026-06-29', 1, 83_000);
  const newReading = makeReading('2027-08-02', 1, 80_000);
  const readings = [old, recent, sameDay, { ...sameDay }];
  const windows: string[][] = [];
  let failPage = '';
  vi.stubGlobal('fetch', vi.fn(async (raw: string) => {
    if (raw.endsWith('/token')) return new Response('fixture.private.signature');
    const url = new URL(raw);
    const [start, end] = url.pathname.split('/').slice(-2);
    expect(url.search).toBe('?includeAll=true');
    // A long backfill can span many pages, but Garmin limits each request to a year.
    expect(Date.parse(end) - Date.parse(start)).toBeGreaterThanOrEqual(0);
    expect(Date.parse(end) - Date.parse(start)).toBeLessThanOrEqual(364 * 86_400_000);
    windows.push([start, end]);
    if (end === failPage) return new Response('', { status: 503 });
    const dates = [...new Set(readings.filter(row => row.calendarDate >= start && row.calendarDate <= end).map(row => row.calendarDate))];
    return Response.json({
      dailyWeightSummaries: dates.map(summaryDate => {
        const allWeightMetrics = readings.filter(row => row.calendarDate === summaryDate);
        return summaryDate === old.calendarDate
          ? { summaryDate, numOfWeightEntries: 1, latestWeight: old, allWeightMetrics: null }
          : { summaryDate, numOfWeightEntries: allWeightMetrics.length, allWeightMetrics };
      }),
      previousDateWeight: readings.filter(row => row.calendarDate < start).at(-1),
      nextDateWeight: makeReading('2028-01-01', 1, 99),
      totalAverage: { weight: 99 },
    });
  }));
  expect((await patch({ action: 'save', key: 'fixture-private-garmin-key' })).status).toBe(200);
  await syncDueGarminProfiles();
  expect(windows).toEqual([]);
  failPage = '2023-05-01';
  expect((await patch({ action: 'sync' })).status).toBe(502);
  expect(await weights()).toEqual([]);
  failPage = '';
  clock.mockReturnValue(Date.now() + 60_001);
  windows.length = 0;
  expect(await (await patch({ action: 'sync' })).json()).toMatchObject({ imported: 4 });
  expect(windows.map(([, end]) => end)).toEqual(['2026-07-02', old.calendarDate]);
  expect((await weights()).map((row: { weightKg: number }) => row.weightKg).sort()).toEqual([81.5, 81.5, 82, 85]);
  expect(await weights()).toEqual(expect.arrayContaining([
    expect.objectContaining({ weightKg: 85, recordedAt: '2023-05-01', id: 'garmin:sample:12345' }),
    expect.objectContaining({ weightKg: 81.5, recordedAt: '2026-06-30' }),
    expect.objectContaining({ weightKg: 82, recordedAt: '2026-06-30T01:00:00.000Z' }),
  ]));
  clock.mockReturnValue(Date.now() + 60_001);
  expect(await (await patch({ action: 'sync' })).json()).toMatchObject({ imported: 0 });

  readings.push(late, newReading);
  clock.mockReturnValue(Date.parse('2027-08-03T12:00:00Z'));
  headers.Cookie = `${SYNC_SESSION_COOKIE}=${createSession('owner')}`;
  windows.length = 0;
  await syncDueGarminProfiles();
  expect(windows).toEqual([['2026-08-05', '2027-08-04'], ['2026-06-24', '2026-08-04']]);
  expect((await weights()).map((row: { weightKg: number }) => row.weightKg).sort()).toEqual([80, 81.5, 81.5, 82, 83, 85]);
  clock.mockReturnValue(Date.parse('2027-08-04T12:00:01Z'));
  windows.length = 0;
  await syncDueGarminProfiles();
  expect(windows).toEqual([['2027-07-27', '2027-08-05']]);
  expect(await weights()).toHaveLength(6);
});
