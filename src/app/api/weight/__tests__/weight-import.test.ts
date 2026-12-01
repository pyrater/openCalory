import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createProfile, getProfiles, rotateShortcut } from '@/lib/auth/profile-registry';
import { applyTableMutation, resetServerDbForTests, withProfileDatabase } from '@/lib/db/server-db';
import { POST } from '../import/route';

const originalKey = process.env.SHORTCUT_API_KEY;
let directory: string | undefined;
const call = (payload: unknown, authorization = 'Bearer shortcut-test') => POST(new Request('http://localhost/api/weight/import', { method: 'POST', headers: { authorization, 'content-type': 'application/json' }, body: JSON.stringify(payload) }));

describe('POST /api/weight/import', () => {
  beforeEach(async () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'weight-import-'));
    vi.stubEnv('TURSO_DATABASE_URL', `file:${path.join(directory, 'opencalory.db')}`);
    vi.stubEnv('PROFILE_MASTER_KEY', '');
    vi.stubEnv('SHORTCUT_API_KEY', 'shortcut-test');
    resetServerDbForTests();
    await applyTableMutation({ table: 'weightLogs', op: 'clear' });
  });
  afterEach(() => {
    if (originalKey === undefined) delete process.env.SHORTCUT_API_KEY;
    else process.env.SHORTCUT_API_KEY = originalKey;
    vi.unstubAllEnvs();
    resetServerDbForTests();
    if (directory) fs.rmSync(directory, { recursive: true, force: true });
    directory = undefined;
  });

  it('strictly validates and upserts a deterministic daily Apple Health entry without changing Garmin/manual rows', async () => {
    await applyTableMutation({ table: 'weightLogs', op: 'put', values: [
      { id: 'manual-1', date: '2026-11-20', weightKg: 75, source: 'manual', recordedAt: '2026-11-20T08:00:00.000Z', createdAt: 1, updatedAt: 1 },
      { id: 'garmin-1', date: '2026-11-20', weightKg: 74, source: 'garmin', recordedAt: '2026-11-20T09:00:00.000Z', createdAt: 2, updatedAt: 2 },
    ] });
    const bad = await call({ weight_kg: 0 });
    expect(bad.status).toBe(400);
    const first = await call({ weight_kg: '76.25', date: '2026-11-20', recorded_at: '2026-11-20T10:00:00Z' });
    expect(first.status).toBe(200);
    expect((await first.json()).id).toBe('w_apple_health_2026-11-20');
    const second = await call({ weight_kg: 77, date: '2026-11-20', recorded_at: '2026-11-20T11:00:00Z' });
    expect(second.status).toBe(200);
    const records = await (await import('@/lib/db/server-db')).getAllCentralTables();
    expect(records.tables.weightLogs).toHaveLength(3);
    expect(records.tables.weightLogs.find(row => row.id === 'w_apple_health_2026-11-20')?.weightKg).toBe(77);
    expect(records.tables.weightLogs.map(row => row.id).sort()).toEqual(['garmin-1', 'manual-1', 'w_apple_health_2026-11-20']);
  });

  it('rejects the legacy global key in household mode and confines a scoped shortcut to its profile', async () => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'weight-import-household-'));
    vi.stubEnv('TURSO_DATABASE_URL', `file:${path.join(directory, 'owner.db')}`);
    vi.stubEnv('PROFILE_MASTER_KEY', 'profile-master-key-1234567890');
    getProfiles();
    const profile = createProfile('Fixture Member', 'fixture-member-key');
    const scopedKey = rotateShortcut(profile.id);
    expect((await call({ weight_kg: 76 }, 'Bearer shortcut-test')).status).toBe(401);
    const imported = await call({ weight_kg: 76, date: '2026-11-20' }, `Bearer ${scopedKey}`);
    expect(imported.status).toBe(200);
    resetServerDbForTests();
    const tables = await withProfileDatabase('owner', async () => (await import('@/lib/db/server-db')).getAllCentralTables());
    expect(tables.tables.weightLogs).toHaveLength(0);
  });
});
