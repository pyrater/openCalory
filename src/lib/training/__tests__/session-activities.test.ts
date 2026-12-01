import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { deleteSession, finishSession, getActiveSession, removeSessionActivity, renameSession, saveSessionActivity, startSession } from '../repo';
import { sessionTitle } from '../session-title';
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

it('updates automatic titles, preserves a saved name, and goes back to automatic when cleared', async () => {
  const session = await startSession({ date: '2026-11-30' });
  const run: ManualWorkout = { id: 'run', date: session.date, source: 'manual', kind: 'cardio', name: 'Running, 5.2 mph', durationMinutes: 23, distanceKm: 3.218688, calories: 203 };
  try {
    expect(sessionTitle(session)).toBe('Workout');
    await saveSessionActivity(session.id, run);
    expect(sessionTitle((await getActiveSession())!)).toBe('2 mi Run 23 min - 203 cal');
    await renameSession(session.id, '  Morning loop  ');
    await saveSessionActivity(session.id, { ...run, calories: 0 });
    expect(sessionTitle((await getActiveSession())!)).toBe('Morning loop');
    await renameSession(session.id, '');
    expect(sessionTitle((await getActiveSession())!)).toBe('2 mi Run 23 min - 0 cal');
  } finally {
    await deleteSession(session.id);
  }
});
