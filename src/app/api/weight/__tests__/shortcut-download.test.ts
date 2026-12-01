import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET } from '../shortcut/route';
import { GET as getStatus } from '../status/route';

let directory: string | undefined;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'shortcut-download-'));
  vi.stubEnv('PROFILE_MASTER_KEY', '');
  vi.stubEnv('SHORTCUT_API_KEY', '');
  vi.stubEnv('TURSO_DATABASE_URL', `file:${join(directory, 'test.db')}`);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});

it('advertises the configured download and serves the supplied bytes unchanged as a Shortcut attachment', async () => {
  const file = join(directory!, 'OpenCalory.shortcut');
  // Transport fixture only: not an Apple-signed shortcut.
  const bytes = Uint8Array.of(0, 1, 254, 255);
  await writeFile(file, bytes);
  vi.stubEnv('APPLE_HEALTH_SHORTCUT_FILE', file);
  vi.stubEnv('APPLE_HEALTH_SHORTCUT_ICLOUD_URL', `https://www.icloud.com/shortcuts/${'a'.repeat(32)}`);

  const status = await (await getStatus()).json();
  expect(status.installer).toEqual({ downloadAvailable: true, iCloudUrl: `https://www.icloud.com/shortcuts/${'a'.repeat(32)}` });
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get('content-disposition')).toBe('attachment; filename="OpenCalory-Apple-Health.shortcut"');
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
});

it('hides missing files and rejects links that do not point to an iCloud shortcut', async () => {
  vi.stubEnv('APPLE_HEALTH_SHORTCUT_FILE', join(directory!, 'missing.shortcut'));
  vi.stubEnv('APPLE_HEALTH_SHORTCUT_ICLOUD_URL', `https://www.icloud.com.example.org/shortcuts/${'a'.repeat(32)}`);

  expect((await (await getStatus()).json()).installer).toBeUndefined();
  expect((await GET()).status).toBe(404);
});
