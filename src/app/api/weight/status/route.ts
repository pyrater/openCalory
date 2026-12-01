import { observeApi } from '@/lib/server-diagnostics';
import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS, getRequestProfile } from '@/lib/auth/sync-auth';
import { hasProfileScopedShortcut, hasProfileShortcut, isProfileMode } from '@/lib/auth/profile-registry';
import { getShortcutSyncStatus, withProfileDatabase } from '@/lib/db/server-db';
import { getAppleHealthInstaller } from '@/lib/auth/apple-health-installer';

export const dynamic = 'force-dynamic';

async function getHandler(request?: Request) {
  if (isProfileMode()) {
    const profile = getRequestProfile(request);
    if (!profile) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
    return withProfileDatabase(profile.id, () => readStatus(hasProfileShortcut(profile.id), hasProfileScopedShortcut(profile.id)));
  }
  return readStatus(Boolean(process.env.SHORTCUT_API_KEY?.trim()), Boolean(process.env.SHORTCUT_API_KEY?.trim()));
}

async function readStatus(configured: boolean, importConfigured = configured) {
  let connected = false;
  let lastSyncedAt: string | null = null;

  if (configured) {
    try {
      const syncStatus = await getShortcutSyncStatus();
      connected = syncStatus.connected;
      lastSyncedAt = syncStatus.lastSyncedAt;
    } catch {
      connected = false;
      lastSyncedAt = null;
    }
  }

  return NextResponse.json(
    { configured, connected, lastSyncedAt, household: isProfileMode(), importConfigured, installer: await getAppleHealthInstaller() },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}

export const GET = observeApi('weight', getHandler);
