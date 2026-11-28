import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { GET as status, POST as login, DELETE as logout } from '@/app/api/auth/sync-session/route';
import { POST as add, PATCH as change, DELETE as remove } from '@/app/api/auth/profiles/route';
import { GET as read, POST as sync } from '@/app/api/db/sync/route';
import { GET as shortcut } from '@/app/api/weight/latest/route';
import { resetServerDbForTests } from '@/lib/db/server-db';
import { PROFILE_HEADER } from '../profile-contract';

let directory: string | undefined;
afterEach(() => {
  resetServerDbForTests();
  vi.unstubAllEnvs();
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
});

function request(url: string, method: string, headers: Record<string, string> = {}, body?: object) {
  return new Request(`http://localhost${url}`, {
    method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body),
  });
}

it('accepts only the configured HTTPS browser origin behind a reverse proxy', async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'openCalory-origin-'));
  vi.stubEnv('TURSO_DATABASE_URL', `file:${path.join(directory, 'opencalory.db')}`);
  vi.stubEnv('PROFILE_MASTER_KEY', 'fixture-master-key-for-origin-test-only');
  vi.stubEnv('SYNC_ACCESS_KEY', 'fixture-owner-key-for-origin-test-only');
  vi.stubEnv('OPENCALORY_PUBLIC_ORIGIN', 'https://diary.example.test');
  const body = { passphrase: 'fixture-owner-key-for-origin-test-only' };
  expect((await login(request('/api/auth/sync-session', 'POST', { Origin: 'http://localhost' }, body))).status).toBe(403);
  const headers = { Origin: 'https://diary.example.test' };
  const response = await login(request('/api/auth/sync-session', 'POST', headers, body));
  expect(response.status).toBe(200);
  const session = { ...headers, Cookie: response.headers.get('set-cookie')!.split(';')[0], [PROFILE_HEADER]: 'owner' };
  expect((await change(request('/api/auth/profiles', 'PATCH', session, { name: 'New name' }))).status).toBe(200);
  expect((await logout(request('/api/auth/sync-session', 'DELETE', session))).status).toBe(200);
});

it('accepts distinct four-digit master and profile keys for enrollment and rotation', async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'openCalory-pin-'));
  vi.stubEnv('TURSO_DATABASE_URL', `file:${path.join(directory, 'opencalory.db')}`);
  vi.stubEnv('PROFILE_MASTER_KEY', '0794');
  vi.stubEnv('SYNC_ACCESS_KEY', 'fixture-owner-key');
  const authPath = '/api/auth/sync-session';
  const profilesPath = '/api/auth/profiles';
  expect((await status(request(authPath, 'GET')).json()).profileManagementEnabled).toBe(true);
  const enrollment = { name: 'Fixture Member', masterKey: '0794', passphrase: '0268' };
  expect((await add(request(profilesPath, 'POST', {}, { ...enrollment, passphrase: '268' }))).status).toBe(400);
  expect((await add(request(profilesPath, 'POST', {}, { ...enrollment, passphrase: enrollment.masterKey }))).status).toBe(409);
  expect((await add(request(profilesPath, 'POST', {}, enrollment))).status).toBe(201);
  expect((await login(request(authPath, 'POST', {}, { passphrase: enrollment.masterKey }))).status).toBe(401);
  const response = await login(request(authPath, 'POST', {}, { passphrase: enrollment.passphrase }));
  expect(response.status).toBe(200);
  const { profile } = await response.json();
  const session = { Cookie: response.headers.get('set-cookie')!.split(';')[0], [PROFILE_HEADER]: profile.id };
  const rotation = { passphrase: enrollment.passphrase, newPassphrase: '0429' };
  expect((await change(request(profilesPath, 'PATCH', session, rotation))).status).toBe(200);
  const updated = await login(request(authPath, 'POST', {}, { passphrase: rotation.newPassphrase }));
  expect(updated.status).toBe(200);
  expect((await updated.json()).profile.id).toBe(profile.id);
});

it('keeps owner and member sync, shortcut credentials, and deletion isolated', async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'openCalory-household-'));
  const ownerFile = path.join(directory, 'opencalory.db');
  vi.stubEnv('TURSO_DATABASE_URL', `file:${ownerFile}`);
  const masterKey = 'fixture-only-master-key-never-used-in-production';
  const ownerKey = 'fixture-owner-private-key';
  const memberKey = 'fixture-member-private-key';
  const ownerShortcut = 'fixture-owner-shortcut-key';
  vi.stubEnv('PROFILE_MASTER_KEY', masterKey);
  vi.stubEnv('SYNC_ACCESS_KEY', ownerKey);
  vi.stubEnv('SHORTCUT_API_KEY', ownerShortcut);
  const createBody = { name: 'Fixture Member', passphrase: memberKey, masterKey };
  expect((await add(request('/api/auth/profiles', 'POST', {}, { ...createBody, masterKey: ownerKey }))).status).toBe(401);
  expect((await add(request('/api/auth/profiles', 'POST', {}, createBody))).status).toBe(201);
  expect((await add(request('/api/auth/profiles', 'POST', {}, createBody))).status).toBe(409);

  async function signIn(passphrase: string) {
    const response = await login(request('/api/auth/sync-session', 'POST', {}, { passphrase }));
    expect(response.status).toBe(200);
    const { profile } = await response.json();
    return { Cookie: response.headers.get('set-cookie')!.split(';')[0], [PROFILE_HEADER]: profile.id };
  }
  const owner = await signIn(ownerKey);
  const member = await signIn(memberKey);
  const date = '2025-04-19';
  function save(headers: typeof owner, id: string, weightKg: number) {
    return sync(request('/api/db/sync', 'POST', headers, { action: 'mutate', table: 'weightLogs', op: 'put', values: [{ id, date, weightKg, recordedAt: `${date}T12:00:00.000Z`, source: 'manual', createdAt: 1, updatedAt: 1 }] }));
  }
  expect((await Promise.all([save(owner, 'owner-row', 72), save(member, 'member-row', 62)])).map(r => r.status)).toEqual([200, 200]);
  expect((await save({ ...member, [PROFILE_HEADER]: 'owner' }, 'stale-row', 80)).status).toBe(401);
  const memberResponse = await change(request('/api/auth/profiles', 'PATCH', member, { rotateShortcut: true }));
  expect(memberResponse.status).toBe(200);
  const { shortcutKey } = await memberResponse.json();
  function weight(key: string) {
    return shortcut(request(`/api/weight/latest?date=${date}`, 'GET', { Authorization: `Bearer ${key}` }));
  }
  expect((await (await weight(ownerShortcut)).json()).id).toBe('owner-row');
  expect((await (await weight(shortcutKey)).json()).id).toBe('member-row');
  const memberFile = path.join(directory, 'profiles', `${member[PROFILE_HEADER]}.db`);
  expect(fs.existsSync(memberFile)).toBe(true);
  expect((await remove(request('/api/auth/profiles', 'DELETE', member, { passphrase: ownerKey }))).status).toBe(400);
  expect((await remove(request('/api/auth/profiles', 'DELETE', member, { passphrase: memberKey }))).status).toBe(200);
  expect(fs.existsSync(memberFile)).toBe(false);
  expect(fs.existsSync(ownerFile)).toBe(true);
  expect((await weight(shortcutKey)).status).toBe(401);
  expect((await read(request('/api/db/sync', 'GET', member))).status).toBe(401);
  expect((await (await read(request('/api/db/sync', 'GET', owner))).json()).tables.weightLogs.map((row: { id: string }) => row.id)).toEqual(['owner-row']);
  expect((await remove(request('/api/auth/profiles', 'DELETE', owner, { passphrase: ownerKey }))).status).toBe(200);
  expect(fs.existsSync(ownerFile)).toBe(false);
  expect((await login(request('/api/auth/sync-session', 'POST', {}, { passphrase: ownerKey }))).status).toBe(401);
});
