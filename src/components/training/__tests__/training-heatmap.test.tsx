import React from 'react';
import 'fake-indexeddb/auto';
import { useLiveQuery } from 'dexie-react-hooks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { db } from '@/lib/training/training-db';
import { activityLevel, buildDailyActivity, buildYearGrid, computeActivityStats, type DayActivity } from '@/lib/training/activity';
import { addExerciseToSession, finishSession, getSessionSets, saveSessionActivity, setSetCompleted, startSession, updateSet } from '@/lib/training/repo';
import { getTodayIsoDate } from '@/stores/logger-store';
import { TrainingHeatmap } from '../training-heatmap';
import type { Workout } from '@/lib/workouts/model';

function Calendar({ workouts = [] }: { workouts?: Workout[] }) {
  const sessions = useLiveQuery(() => db.workoutSessions.where('status').equals('completed').toArray(), []);
  return <TrainingHeatmap sessions={sessions} workouts={workouts} />;
}

const days = (...dates: string[]) =>
  new Map<string, DayActivity>(dates.map((date) => [date, { date, sets: 10, volumeKg: 0, routines: ['A'] }]));

describe('Calendario anual de entrenos', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });
  afterEach(() => vi.useRealTimers());

  it('gradúa la intensidad según las series', () => {
    expect([0, 1, 8, 9, 15, 16, 22, 23].map(activityLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4]);
  });

  it('keeps the rolling 53 Monday-first weeks with no future days', () => {
    const grid = buildYearGrid('2026-12-02');
    expect(grid).toHaveLength(53);
    expect(grid[0][0]).toBe('2025-12-01');
    expect(grid[52]).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', null, null, null, null]);
  });

  it('keeps the Consistency heatmap and uses English month and weekday labels', async () => {
    vi.setSystemTime(new Date(2028, 1, 29, 12));
    render(<Calendar />);
    const calendar = await screen.findByRole('region', { name: 'Training calendar' });
    expect(within(calendar).getByRole('heading', { name: 'Consistency' })).toBeVisible();
    expect(within(calendar).getByText('0 training days in the last year')).toBeVisible();
    for (const label of ['Jan', 'Apr', 'Aug', 'Dec', 'M', 'W', 'F', 'S']) {
      expect(within(calendar).getAllByText(label)[0]).toBeVisible();
    }
    expect(within(calendar).queryByText(/^(ene|abr|ago|dic|L|X|V|D)$/)).not.toBeInTheDocument();
  });

  it('keeps workouts from the previous December in the rolling totals and streaks', () => {
    const activity = days('2025-12-22', '2025-12-29', '2026-01-01', '2026-01-03');
    expect(computeActivityStats(activity, '2026-01-02')).toMatchObject({
      daysTrained: 3, thisWeek: 2, currentWeekStreak: 2, bestWeekStreak: 2,
    });
  });

  it('cuenta rachas semanales y no las rompe una semana actual aún sin entrenos', () => {
    const activity = days('2026-11-02', '2026-11-16', '2026-11-18', '2026-11-27');
    // Lunes de la semana siguiente: todavía no se ha entrenado
    expect(computeActivityStats(activity, '2026-11-30')).toEqual({
      daysTrained: 4,
      thisWeek: 0,
      currentWeekStreak: 2,
      bestWeekStreak: 2,
    });
    // Si pasa una semana entera sin entrenar, la racha se pierde
    expect(computeActivityStats(activity, '2026-12-07').currentWeekStreak).toBe(0);
  });

  it('solo cuenta sesiones terminadas con series hechas', async () => {
    const active = await startSession({ date: '2026-11-20' });
    await addExerciseToSession(active.id, { exerciseId: 'ex:x', exerciseName: 'X' }, { sets: 1 });
    const [set] = await getSessionSets(active.id);
    await updateSet(set.id, { weightKg: 50, reps: 10 });
    await setSetCompleted(set.id, true);
    let activity = buildDailyActivity(await db.workoutSessions.toArray(), await db.workoutSets.toArray());
    expect(activity.size).toBe(0);

    await finishSession(active.id);
    activity = buildDailyActivity(await db.workoutSessions.toArray(), await db.workoutSets.toArray());
    expect(activity.get('2026-11-20')).toMatchObject({ sets: 1, volumeKg: 500 });
  });

  it('pinta el día al terminar un entreno y muestra el detalle al tocarlo', async () => {
    const session = await startSession({ date: getTodayIsoDate() });
    await addExerciseToSession(session.id, { exerciseId: 'ex:x', exerciseName: 'X' }, { sets: 2 });
    render(<Calendar />);
    expect(await screen.findByText(/0 training days/)).toBeInTheDocument();

    for (const set of await getSessionSets(session.id)) {
      await updateSet(set.id, { weightKg: 40, reps: 10 });
      await setSetCompleted(set.id, true);
    }
    await finishSession(session.id);

    const cell = await screen.findByRole('button', { name: /: 2 sets/ });
    expect(cell).toHaveAttribute('data-level', '1');
    await waitFor(() => expect(screen.getByText(/1 training day/)).toBeInTheDocument());
    fireEvent.click(cell);
    expect(screen.getByText(/Free session · 2 sets · 800 kg/)).toBeInTheDocument();
  });

  it('lights a single day for manual and Garmin workouts even without sets', () => {
    const date = '2026-11-20';
    const activity = buildDailyActivity([], [], [
      { id: 'walk', date, source: 'manual', kind: 'cardio', name: 'Walk', durationMinutes: 30 },
      { id: 'garmin-run', date, source: 'garmin', kind: 'cardio', name: 'Run' },
    ]);
    expect(activity.get(date)).toMatchObject({ sets: 0, routines: ['Walk', 'Run'] });
    expect(computeActivityStats(activity, date).daysTrained).toBe(1);
  });

  it('includes a session logged only with activities after it is finished', async () => {
    const date = getTodayIsoDate();
    const session = await startSession({ date });
    await saveSessionActivity(session.id, { id: 'row', date, source: 'manual', kind: 'strength', name: 'Row', sets: 3, reps: 10, weightKg: 40 });
    expect(buildDailyActivity(await db.workoutSessions.toArray(), []).size).toBe(0);
    await finishSession(session.id);
    expect(buildDailyActivity(await db.workoutSessions.toArray(), []).get(date)).toMatchObject({ sets: 3, volumeKg: 1200 });
  });

  it('updates the cardio square when a history entry is added or removed', async () => {
    const { rerender } = render(<Calendar />);
    await screen.findByText(/0 training days/);
    rerender(<Calendar workouts={[{ id: 'walk', date: getTodayIsoDate(), source: 'manual', kind: 'cardio', name: 'Walk', durationMinutes: 30 }]} />);
    const cell = screen.getByRole('button', { name: /Workout logged/ });
    expect(cell).toHaveAttribute('data-level', '1');
    fireEvent.click(cell);
    expect(screen.getByText(/· Walk/)).toBeVisible();
    rerender(<Calendar />);
    expect(screen.queryByRole('button', { name: /Workout logged/ })).not.toBeInTheDocument();
    expect(screen.getByText(/0 training days/)).toBeVisible();
  });
});
