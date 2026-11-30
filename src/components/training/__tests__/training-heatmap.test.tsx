import React from 'react';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { db } from '@/lib/training/training-db';
import { activityLevel, buildDailyActivity, buildYearGrid, computeActivityStats, type DayActivity } from '@/lib/training/activity';
import { addExerciseToSession, finishSession, getSessionSets, setSetCompleted, startSession, updateSet } from '@/lib/training/repo';
import { getTodayIsoDate } from '@/stores/logger-store';
import { TrainingHeatmap } from '../training-heatmap';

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

  it.each([[2026, 365], [2028, 366]])('shows every date of %i in Monday-first month grids', (year, count) => {
    const months = buildYearGrid(`${year}-02-15`);
    const dates = months.flat(2).filter(Boolean);
    expect(months).toHaveLength(12);
    expect(new Set(dates).size).toBe(count);
    expect(dates).toHaveLength(count);
    expect(dates[0]).toBe(`${year}-01-01`);
    expect(dates.at(-1)).toBe(`${year}-12-31`);
    expect(dates.includes(`${year}-02-29`)).toBe(count === 366);
    expect(months[0].flat().indexOf(`${year}-01-01`)).toBe(year === 2026 ? 3 : 5);
  });

  it('renders all English months with the local current day marked even without workouts', async () => {
    vi.setSystemTime(new Date(2028, 1, 29, 12));
    render(<TrainingHeatmap />);
    const calendar = await screen.findByRole('region', { name: 'Training calendar' });
    const monthLabels = within(calendar).getAllByRole('heading', { level: 3 }).map(heading => heading.textContent);
    expect(monthLabels).toEqual(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);
    expect(calendar.querySelectorAll('time')).toHaveLength(366);
    expect(calendar.querySelector('[aria-current="date"]')).toHaveAttribute('datetime', '2028-02-29');
    expect(calendar.querySelectorAll('[aria-current="date"]')).toHaveLength(1);
    expect(calendar.querySelector('time[datetime="2028-12-31"]')).toHaveTextContent('31');
    expect(within(calendar).getByText('0 training days in 2028')).toBeVisible();
  });

  it('counts only current-year dates through today without resetting an ongoing weekly streak', () => {
    const activity = days('2025-12-22', '2025-12-29', '2026-01-01', '2026-01-03');
    expect(computeActivityStats(activity, '2026-01-02')).toMatchObject({
      daysTrained: 1, thisWeek: 2, currentWeekStreak: 2, bestWeekStreak: 2,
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
    render(<TrainingHeatmap />);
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
});
