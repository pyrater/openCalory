import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { deleteSession, finishSession, getActiveSession, removeSessionActivity, saveSessionActivity, startSession } from '../repo';
import type { ManualWorkout } from '@/lib/workouts/model';

it('keeps one editable activity per ID and counts saved calories once when finishing', async () => {
  const session = await startSession({ date: '2026-11-30' });
  const run: ManualWorkout = { id: 'run', date: '2026-11-29', source: 'manual', kind: 'cardio', name: 'Running', durationMinutes: 23, distanceKm: 3.218688, speedMph: 5.217, calories: 240 };
  try {
    await saveSessionActivity(session.id, run);
    await saveSessionActivity(session.id, { ...run, calories: 175, caloriesOverride: 175 });
    await saveSessionActivity(session.id, { id: 'lift', date: run.date, source: 'manual', kind: 'strength', name: 'Bench press', sets: 3, reps: 8 });
    await removeSessionActivity(session.id, 'lift');
    expect((await getActiveSession())?.activities).toEqual([{ ...run, date: session.date, calories: 175, caloriesOverride: 175 }]);
    expect(await finishSession(session.id)).toMatchObject({ activityCalories: 175, completedSets: 0 });
    await expect(saveSessionActivity(session.id, run)).rejects.toThrow('already finished');
  } finally {
    await deleteSession(session.id);
  }
});
