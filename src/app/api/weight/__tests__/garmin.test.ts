import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { GET, PATCH, POST } from '../garmin/route';
import { GET as read } from '@/app/api/db/sync/route';
import { createProfile, createSession, getProfiles } from '@/lib/auth/profile-registry';
import { PROFILE_HEADER, SYNC_SESSION_COOKIE } from '@/lib/auth/sync-auth';
import { applyTableMutation, resetServerDbForTests, withProfileDatabase } from '@/lib/db/server-db';

let directory: string;
afterEach(() => {
  resetServerDbForTests();
  vi.unstubAllEnvs();
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
});

it('scopes imports and status to the key owner, does not restore deletions, and revokes old keys', async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'openCalory-garmin-'));
  vi.stubEnv('TURSO_DATABASE_URL', `file:${path.join(directory, 'db.sqlite')}`);
  vi.stubEnv('PROFILE_MASTER_KEY', 'fixture-master');
  getProfiles();
  const member = createProfile('Member', 'fixture-member');
  const headers = (id: string) => ({ [PROFILE_HEADER]: id, Cookie: `${SYNC_SESSION_COOKIE}=${createSession(id)}` });
  const owner = headers('owner');
  const wife = headers(member.id);
  const req = (method: string, headers: Record<string, string>, body?: object, route = '/api/weight/garmin') =>
    new Request(`http://localhost${route}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  const browserUpdate = (headers: Record<string, string>, action: string) => PATCH(req('PATCH', { Origin: 'http://localhost', ...headers }, { action }));
  expect((await browserUpdate({ ...wife, [PROFILE_HEADER]: 'owner' }, 'rotate')).status).toBe(401);
  expect((await browserUpdate({ ...wife, Origin: 'https://external.test' }, 'rotate')).status).toBe(403);
  const { key: first } = await (await browserUpdate(owner, 'rotate')).json();
  const { key: second } = await (await browserUpdate(wife, 'rotate')).json();
  const log = { sampleId: '32922', date: '2026-06-30', recordedAt: '2026-07-01T05:00:00.000Z', weightKg: 81.35 };
  const ingest = (key: string, weights = [log], extra = {}) => POST(req('POST', { Authorization: `Bearer ${key}` }, { weights, ...extra }));
  expect((await ingest('fixture-master')).status).toBe(401);
  expect((await ingest(first, [{ ...log, date: '2026-06-31' }])).status).toBe(400);
  expect((await ingest(first, [log], { profileId: member.id })).status).toBe(400);
  expect(await (await ingest(first)).json()).toEqual({ imported: 1 });
  expect(await (await ingest(first)).json()).toEqual({ imported: 0 });
  expect(await (await ingest(second, [{ ...log, weightKg: 62 }])).json()).toEqual({ imported: 1 });
  const weights = async (session: Record<string, string>) => (await (await read(req('GET', session, undefined, '/api/db/sync'))).json()).tables.weightLogs;
  expect(await weights(owner)).toMatchObject([{ date: '2026-06-30', weightKg: 81.35, source: 'garmin' }]);
  expect(await weights(wife)).toMatchObject([{ weightKg: 62 }]);
  expect(await (await GET(req('GET', wife))).json()).toMatchObject({ configured: true, lastSyncedAt: expect.any(String) });
  const [entry] = await weights(owner);
  await withProfileDatabase('owner', () => applyTableMutation({ table: 'weightLogs', op: 'delete', keys: [entry.id] }));
  expect(await (await ingest(first)).json()).toEqual({ imported: 0 });
  expect(await weights(owner)).toEqual([]);
  await browserUpdate(owner, 'rotate');
  expect((await ingest(first)).status).toBe(401);
  await browserUpdate(wife, 'disconnect');
  expect((await ingest(second)).status).toBe(401);
  expect(await weights(wife)).toHaveLength(1);
});
