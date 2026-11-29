import { observeApi } from '@/lib/server-diagnostics';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import {
  applyTableMutation,
  getAllCentralTables,
  getServerDbStatus,
  syncCentralTables,
  withProfileDatabase,
  type CentralTableName,
} from '@/lib/db/server-db';
import { NO_STORE_HEADERS, getRequestProfile, requireSyncAuth } from '@/lib/auth/sync-auth';
import { isProfileMode } from '@/lib/auth/profile-registry';

export const dynamic = 'force-dynamic';

const VALID_TABLES = new Set<CentralTableName>([
  'foodLogs',
  'foodsCache',
  'customRecipes',
  'userGoals',
  'weightLogs',
  'pinnedFoods',
]);
const VALID_OPS = new Set(['put', 'delete', 'clear']);

function runScoped(request: Request | undefined, run: () => Promise<NextResponse>) {
  const authError = requireSyncAuth(request);
  if (authError) return Promise.resolve(authError);
  if (!isProfileMode()) return run();
  const profile = getRequestProfile(request);
  if (!profile) return Promise.resolve(NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS }));
  return withProfileDatabase(profile.id, run);
}

async function getHandler(request?: Request) {
  return runScoped(request, readTables);
}

async function readTables() {
  try {
    const status = getServerDbStatus();
    const data = await getAllCentralTables();
    return NextResponse.json(
      { ok: true, ...status, ...data },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

async function postHandler(request: Request) {
  return runScoped(request, () => updateTables(request));
}

async function updateTables(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;

    if (body?.action === 'mutate') {
      const table = body.table as CentralTableName;
      const op = body.op as 'put' | 'delete' | 'clear';

      if (!VALID_TABLES.has(table) || !VALID_OPS.has(op)) {
        return NextResponse.json(
          { ok: false, error: 'Invalid table or operation' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      await applyTableMutation({
        table,
        op,
        values: Array.isArray(body.values) ? body.values : undefined,
        keys: Array.isArray(body.keys) ? body.keys.map(String) : undefined,
        deletedAt:
          typeof body.deletedAt === 'number' && Number.isFinite(body.deletedAt)
            ? body.deletedAt
            : undefined,
      });

      return NextResponse.json(
        { ok: true },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (body?.action === 'sync') {
      const mode = body.mode === 'replace' ? 'replace' : 'merge';
      const tables = body.tables ?? {};
      const result = await syncCentralTables(tables, mode);
      const status = getServerDbStatus();

      return NextResponse.json(
        { ok: true, ...status, ...result },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: false, error: 'Invalid sync action' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    const statusCode =
      err instanceof ZodError || err instanceof SyntaxError ? 400 : 500;
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { ok: false, error: message },
      { status: statusCode, headers: NO_STORE_HEADERS }
    );
  }
}

export const GET = observeApi('sync_read', getHandler);

export const POST = observeApi('sync_write', postHandler);
