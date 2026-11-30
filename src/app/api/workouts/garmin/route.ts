import { NextResponse } from 'next/server';
import { GarminPersonalError, personalStatus, syncPersonalActivities } from '@/lib/auth/garmin-personal';
import { hasValidRequestOrigin } from '@/lib/auth/request-origin';
import { getRequestProfile, NO_STORE_HEADERS } from '@/lib/auth/sync-auth';
import { withProfileDatabase } from '@/lib/db/server-db';
import { observeApi } from '@/lib/server-diagnostics';
import { readWorkouts } from '@/lib/workouts/storage';

const out = (body: object, status = 200) => NextResponse.json(body, { status, headers: NO_STORE_HEADERS });

async function postHandler(request: Request) {
  if (!hasValidRequestOrigin(request)) return out({ error: 'Invalid request origin.' }, 403);
  try {
    const profile = getRequestProfile(request);
    if (!profile) return out({ error: 'Sign in to your household profile to sync Garmin workouts.' }, 401);
    const stillAuthorized = () => !request.signal.aborted && getRequestProfile(request)?.id === profile.id;
    const imported = await syncPersonalActivities(profile.id, stillAuthorized);
    if (!stillAuthorized()) return out({ error: 'Session changed.' }, 401);
    const workouts = await withProfileDatabase(profile.id, readWorkouts);
    return out({ imported, workouts, garminConnected: personalStatus(profile.id).connected });
  } catch (error) {
    if (error instanceof GarminPersonalError) return out({ error: error.message }, error.status);
    return out({ error: 'Garmin workout sync is temporarily unavailable.' }, 503);
  }
}

export const POST = observeApi('garmin_workouts', postHandler);
