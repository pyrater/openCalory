import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { GET as status, POST as login } from '@/app/api/auth/sync-session/route';
import { POST as security } from '@/app/api/auth/totp/route';
import { DELETE as removeProfile, PATCH as changeProfile, POST as createProfile } from '@/app/api/auth/profiles/route';
import { PROFILE_HEADER } from '../profile-contract';

function request(body?: object, cookie?: string, id = 'owner', method = 'POST') {
  return new Request('https://fixture.example.test/api/auth', {
    method, headers: { 'Content-Type': 'application/json', Origin: 'https://fixture.example.test', ...(cookie ? { Cookie: cookie, [PROFILE_HEADER]: id } : {}) },
    body: body && JSON.stringify(body),
  });
}

function authenticatorCode(secret: string, stepOffset = 0) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map(c => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map(b => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset));
  const digest = createHmac('sha1', key).update(counter).digest();
  return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

it('enrolls one account, requires both factors, prevents replay, and supports recovery and disabling', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'oc-totp-'));
  const passphrase = 'fixture-owner-unlock';
  try {
    vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    vi.stubEnv('TURSO_DATABASE_URL', `file:${join(dir, 'diary.db')}`);
    vi.stubEnv('PROFILE_MASTER_KEY', 'fixture-master');
    vi.stubEnv('SYNC_ACCESS_KEY', passphrase);
    vi.stubEnv('OPENCALORY_PUBLIC_ORIGIN', 'https://fixture.example.test');
    const owner = async () => (await login(request({ passphrase }))).headers.get('set-cookie')!.split(';')[0];
    const first = await owner();
    const second = await owner();
    const start = await security(request({ action: 'start', passphrase }, first));
    expect(start.status).toBe(200);
    const { secret } = await start.json();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect((await security(request({ action: 'confirm', code: authenticatorCode(secret) }, second))).status).toBe(400);
    const code = authenticatorCode(secret);
    const confirmation = await security(request({ action: 'confirm', code }, first));
    expect(confirmation.status).toBe(200);
    const { recoveryCodes } = await confirmation.json();
    expect(recoveryCodes).toHaveLength(10);
    expect((await status(request(undefined, second, 'owner', 'GET')).json()).authenticated).toBe(false);
    expect((await status(request(undefined, first, 'owner', 'GET')).json()).authenticated).toBe(true);
    const challenge = await login(request({ passphrase }));
    expect(challenge.headers.get('set-cookie')).toBeNull();
    expect(await challenge.json()).toMatchObject({ authenticated: false, secondFactorRequired: true });
    expect((await login(request({ passphrase, code }))).status).toBe(401);
    const valid = await login(request({ passphrase, code: authenticatorCode(secret, 1) }));
    expect(valid.status).toBe(200);
    expect((await login(request({ passphrase, code: authenticatorCode(secret, 1) }))).status).toBe(401);
    expect((await createProfile(request({ masterKey: 'fixture-master', name: 'Member', passphrase: 'fixture-member' }))).status).toBe(201);
    expect((await login(request({ passphrase: 'fixture-member' }))).status).toBe(200);
    expect((await removeProfile(request({ passphrase }, first, 'owner', 'DELETE'))).status).toBe(400);
    expect((await changeProfile(request({ passphrase, newPassphrase: 'replacement' }, first, 'owner', 'PATCH'))).status).toBe(400);
    expect((await login(request({ passphrase, code: recoveryCodes[0] }))).status).toBe(200);
    expect((await login(request({ passphrase, code: recoveryCodes[0] }))).status).toBe(401);
    expect((await security(request({ action: 'disable', passphrase, code: recoveryCodes[1] }, first))).status).toBe(200);
    expect((await login(request({ passphrase }))).status).toBe(200);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
});
