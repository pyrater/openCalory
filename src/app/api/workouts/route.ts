import { NextResponse } from 'next/server';
import { z } from 'zod';
import { personalStatus } from '@/lib/auth/garmin-personal';
import { isProfileMode } from '@/lib/auth/profile-registry';
import { hasValidRequestOrigin } from '@/lib/auth/request-origin';
import { getRequestProfile, isSyncAuthConfigured, NO_STORE_HEADERS, requireSyncAuth } from '@/lib/auth/sync-auth';
import { withProfileDatabase } from '@/lib/db/server-db';
import { readLimitedJson } from '@/lib/http/read-limited-json';
import { manualWorkoutId, manualWorkoutSchema } from '@/lib/workouts/model';
import { readWorkouts, saveManualWorkouts } from '@/lib/workouts/storage';

export const dynamic = 'force-dynamic';
const out = (body: object, status = 200) => NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
const editSchema = z.strictObject({
  workouts: z.array(manualWorkoutSchema).max(200),
  deletedIds: z.array(manualWorkoutId).max(200),
});

async function handle(request: Request, write: boolean) {
  if (write && !hasValidRequestOrigin(request)) return out({ error: 'Invalid request origin.' }, 403);
  try {
    const authError = requireSyncAuth(request);
    if (authError) return authError;
    if (!isSyncAuthConfigured()) return out({ error: 'Workout sync requires a protected server.' }, 503);
    const profile = getRequestProfile(request);
    if (isProfileMode() && !profile) return out({ error: 'Sign in to your household profile first.' }, 401);
    const edits = write ? editSchema.safeParse(await readLimitedJson(request, 140_000)) : null;
    if (edits && !edits.success) return out({ error: 'Invalid workout changes.' }, 400);
    if (profile && getRequestProfile(request)?.id !== profile.id) return out({ error: 'Session changed.' }, 401);
    const run = async () => {
      if (edits?.success) await saveManualWorkouts(edits.data.workouts, edits.data.deletedIds);
      return out({ workouts: await readWorkouts(), garminConnected: profile ? personalStatus(profile.id).connected : false });
    };
    return await (profile ? withProfileDatabase(profile.id, run) : run());
  } catch {
    return out({ error: 'Workout sync is temporarily unavailable.' }, 503);
  }
}

export function GET(request: Request) { return handle(request, false); }
export function PUT(request: Request) { return handle(request, true); }
