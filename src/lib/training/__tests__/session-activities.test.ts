import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { addExerciseToSession, deleteSession, discardEmptySession, finishSession, getActiveSession, getSessionSets, removeSessionActivity, renameSession, saveSessionActivity, startSession } from '../repo';
import { sessionTitle } from '../session-title';
import type { ManualWorkout } from '@/lib/workouts/model';

it('keeps one editable activity per ID and counts saved calories once when finishing', async () => {
  const session = await startSession({ date: '2026-11-30' });
  const run: ManualWorkout = { id: 'run', date: session.date, source: 'manual', kind: 'cardio', name: 'Running', durationMinutes: 23, distanceKm: 3.218688, speedMph: 5.217, calories: 240 };
  try {
    await saveSessionActivity(session.id, run);
    await saveSessionActivity(session.id, { ...run, calories: 175, caloriesOverride: 175 });
    await saveSessionActivity(session.id, { id: 'lift', date: run.date, source: 'manual', kind: 'strength', name: 'Bench press', sets: 3, reps: 8 });
    await removeSessionActivity(session.id, 'lift');
    expect((await getActiveSession())?.activities).toEqual([{ ...run, date: session.date, calories: 175, caloriesOverride: 175 }]);
    expect(await finishSession(session.id, session.startedAt + 1000)).toMatchObject({ activityCalories: 175, completedSets: 0, durationMin: 23 });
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

it('moves the whole workout to an edited exercise date without changing session timing', async () => {
  const session = await startSession({ date: '2026-11-30' });
  const pastDate = '2026-11-27';
  const run: ManualWorkout = { id: 'run', date: session.date, source: 'manual', kind: 'cardio', name: 'Run', durationMinutes: 23 };
  try {
    await addExerciseToSession(session.id, { exerciseId: 'bench', exerciseName: 'Bench press' }, { sets: 1 });
    const [originalSet] = await getSessionSets(session.id);
    await saveSessionActivity(session.id, run);
    await saveSessionActivity(session.id, { ...run, id: 'walk', name: 'Walk' });
    await saveSessionActivity(session.id, { ...run, date: pastDate });

    expect(await getActiveSession()).toMatchObject({
      date: pastDate,
      startedAt: session.startedAt,
      activities: [{ id: 'run', date: pastDate, durationMinutes: 23 }, { id: 'walk', date: pastDate }],
    });
    const sets = await getSessionSets(session.id);
    expect(sets).toMatchObject([{ ...originalSet, date: pastDate, updatedAt: expect.any(Number) }]);
    expect(sets[0].updatedAt).toBeGreaterThan(originalSet.updatedAt);
  } finally {
    await deleteSession(session.id);
  }
});

it('discards an untouched workout so the next session starts fresh', async () => {
  const draft = await startSession({ date: '2026-11-29' });
  try {
    await discardEmptySession(draft.id);
    expect(await getActiveSession()).toBeUndefined();
  } finally {
    await deleteSession(draft.id);
  }
});

it('keeps a workout with an exercise added for live set tracking', async () => {
  const draft = await startSession();
  try {
    await addExerciseToSession(draft.id, { exerciseId: 'bench', exerciseName: 'Bench press' }, { sets: 1 });
    await discardEmptySession(draft.id);
    expect(await getActiveSession()).toMatchObject({ id: draft.id });
    expect(await getSessionSets(draft.id)).toHaveLength(1);
  } finally {
    await deleteSession(draft.id);
  }
});

it.each([
  { durations: [15.2, 7.8, undefined], expected: 23 },
  { durations: [undefined], expected: 8 },
])('reports $expected minutes for logged durations $durations', async ({ durations, expected }) => {
  const session = await startSession({ date: '2026-11-30' });
  try {
    for (const [index, durationMinutes] of durations.entries()) {
      await saveSessionActivity(session.id, {
        id: `lift-${index}`, date: session.date, source: 'manual', kind: 'strength', name: 'Bench press', sets: 3, reps: 8, durationMinutes,
      });
    }
    expect(await finishSession(session.id, session.startedAt + 8 * 60_000)).toMatchObject({ durationMin: expected });
  } finally {
    await deleteSession(session.id);
  }
});
