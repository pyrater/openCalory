import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { authenticateProfile, createProfile, createSession, disableProfile, getProfiles, getSessionProfile, isActiveProfileId, isProfileMode, profileForShortcut, revokeSession } from '../profile-registry';

describe('profile registry', () => {
  let directory: string;
  const original = { master: process.env.PROFILE_MASTER_KEY, database: process.env.DATABASE_URL, sync: process.env.SYNC_ACCESS_KEY, shortcut: process.env.SHORTCUT_API_KEY };
  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'opencalory-profile-test-'));
    process.env.PROFILE_MASTER_KEY = 'a-testing-master-key-that-is-not-a-real-secret';
    process.env.DATABASE_URL = `file:${path.join(directory, 'opencalory.db')}`;
    process.env.SYNC_ACCESS_KEY = 'owner-login-fixture-key';
    process.env.SHORTCUT_API_KEY = 'owner-shortcut-test-key';
  });
  afterEach(() => {
    for (const [key, value] of [['PROFILE_MASTER_KEY', original.master], ['DATABASE_URL', original.database], ['SYNC_ACCESS_KEY', original.sync], ['SHORTCUT_API_KEY', original.shortcut]] as const) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  });
  it('uses a stable owner ID and separate profile credentials and revocable sessions', () => {
    expect(isProfileMode()).toBe(true);
    expect(getProfiles()).toEqual([{ id: 'owner', name: 'Owner', isOwner: true }]);
    expect(authenticateProfile('owner-login-fixture-key')?.id).toBe('owner');
    expect(authenticateProfile(process.env.PROFILE_MASTER_KEY!)).toBeNull();
    const profile = createProfile('Household', 'a-separate-passphrase-with-length');
    expect(profile.id).not.toBe('owner');
    expect(authenticateProfile('a-separate-passphrase-with-length', profile.id)).toEqual(profile);
    expect(authenticateProfile('wrong-passphrase', profile.id)).toBeNull();
    const session = createSession(profile.id);
    expect(getSessionProfile(session)).toEqual(profile);
    revokeSession(session);
    expect(getSessionProfile(session)).toBeNull();
    expect(profileForShortcut('owner-shortcut-test-key')?.id).toBe('owner');
    expect(isActiveProfileId(profile.id)).toBe(true);
    expect(disableProfile(profile.id, 'a-separate-passphrase-with-length')).toBe(true);
    expect(isActiveProfileId(profile.id)).toBe(false);
    expect(getProfiles()).toHaveLength(1);
  });
});
