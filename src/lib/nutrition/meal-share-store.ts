import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@libsql/client';
import { isProfileMode, ownerDatabasePath } from '@/lib/auth/profile-registry';
import { getLibsqlClient, getServerDbStatus } from '@/lib/db/server-db';
import { MEAL_SHARE_DAYS } from './meal-share';

const MAX_ACTIVE_SHARES = 10_000;

async function withShareStore<T>(run: (client: ReturnType<typeof createClient>) => Promise<T>) {
  // Shares are explicitly published snapshots, not part of any profile's diary or sync data.
  const profileMode = isProfileMode();
  if (!profileMode && !getServerDbStatus().configured) throw new Error('Persistent storage required');
  const path = profileMode ? `${ownerDatabasePath()}.shares.db` : null;
  if (path) mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const client = path ? createClient({ url: pathToFileURL(path).href }) : getLibsqlClient();
  try {
    await client.executeMultiple(`CREATE TABLE IF NOT EXISTS meal_shares (
      code TEXT PRIMARY KEY, snapshot TEXT NOT NULL, expires_at INTEGER NOT NULL
    ); CREATE INDEX IF NOT EXISTS idx_meal_shares_expiry ON meal_shares(expires_at);`);
    return await run(client);
  } finally {
    if (path) client.close();
  }
}

export async function saveMealShare(snapshot: string): Promise<string | null> {
  return withShareStore(async (client) => {
    const code = randomBytes(16).toString('base64url');
    const now = Date.now();
    const [, insert] = await client.batch([
      { sql: 'DELETE FROM meal_shares WHERE expires_at <= ?', args: [now] },
      { sql: `INSERT INTO meal_shares (code, snapshot, expires_at)
        SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM meal_shares) < ?`,
        args: [code, snapshot, now + MEAL_SHARE_DAYS * 86_400_000, MAX_ACTIVE_SHARES] },
    ], 'write');
    return insert.rowsAffected === 1 ? code : null;
  });
}

export async function loadMealShare(code: string): Promise<string | null> {
  return withShareStore(async (client) => {
    const { rows } = await client.execute({ sql: 'SELECT snapshot FROM meal_shares WHERE code = ? AND expires_at > ?', args: [code, Date.now()] });
    return typeof rows[0]?.snapshot === 'string' ? rows[0].snapshot : null;
  });
}
