import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { db } from '@/lib/db/opencalory-db';
import type { ManualWorkout, Workout } from '@/lib/workouts/model';
import { WorkoutActivityLog } from '../workout-activity-log';
import { WorkoutHistory } from '../workout-history';

const { save, workouts } = vi.hoisted(() => ({ save: vi.fn(), workouts: [] as Workout[] }));
const remove = vi.fn();

function LogAndHistory() {
  const [editor, setEditor] = useState<ManualWorkout | 'new' | null>(null);
  const state = { workouts, save, remove, garminConnected: false, loading: false, busy: false, error: '', importGarmin: vi.fn(), setError: vi.fn() };
  return <>
    <button type="button" onClick={() => setEditor('new')}>Open workout editor</button>
    <WorkoutActivityLog state={state} editor={editor} setEditor={setEditor} />
    <WorkoutHistory entries={workouts.map(workout => ({ workout, date: workout.date }))} renderSession={() => null} onEdit={setEditor} onDelete={remove} />
  </>;
}
function openLog() {
  render(<LogAndHistory />);
  fireEvent.click(screen.getByRole('button', { name: 'Open workout editor' }));
}

beforeEach(async () => {
  save.mockClear();
  workouts.length = 0;
  await db.weightLogs.clear();
  await db.userGoals.clear();
});

const activity = () => screen.getByRole('combobox', { name: 'Activity / exercise' });
const duration = () => screen.getByRole('spinbutton', { name: /Duration/ });
const calories = () => screen.getByRole('spinbutton', { name: /Estimated calories burned/ });

it('finds a specific running pace in the exercise database and previews its burn without saving', async () => {
  await db.userGoals.put({ id: 'active', dailyCalories: 2000, proteinG: 120, carbsG: 200, fatG: 60, fiberG: 30, micronutrientTargets: {}, weightUnit: 'lb', updatedAt: 1 });
  openLog();
  const search = screen.getByRole('searchbox', { name: 'Find an exercise' });
  fireEvent.change(search, { target: { value: 'run 7.5 mph' } });
  expect(screen.getByText('1 exercise available. Choose one below.')).toBeVisible();
  const result = screen.getByRole('option', { name: /Running.*7.5 mph/ }) as HTMLOptionElement;
  expect(screen.queryByRole('option', { name: 'Walking the dog' })).not.toBeInTheDocument();
  fireEvent.change(activity(), { target: { value: result.value } });
  fireEvent.change(await screen.findByLabelText('Body weight (lb)'), { target: { value: '173.5' } });
  expect(calories()).toHaveValue(null);
  fireEvent.change(duration(), { target: { value: '30' } });
  expect(calories()).toHaveValue(488);
  fireEvent.change(search, { target: { value: 'not an exercise' } });
  expect(screen.getByText('No matching exercises.')).toBeVisible();
  expect(activity()).toHaveValue(result.value);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Add workout' }));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ name: result.value, calories: 488 }));
});

it('uses the latest weigh-in on or before the workout date and updates the estimate as duration or activity changes', async () => {
  const log = { source: 'garmin' as const, createdAt: 100, updatedAt: 100 };
  await db.weightLogs.bulkPut([
    { ...log, id: 'z-earlier', weightKg: 90, date: '2026-10-03', recordedAt: '2026-10-03T08:00:00Z' },
    { ...log, id: 'a-later', weightKg: 80, date: '2026-10-03', recordedAt: '2026-10-03T10:00:00Z' },
    { ...log, id: 'future', weightKg: 100, date: '2026-10-05', recordedAt: '2026-10-05T08:00:00Z' },
  ]);
  openLog();
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-10-04' } });
  await waitFor(() => expect(screen.getByLabelText('Body weight (kg)')).toHaveValue(80));
  fireEvent.change(activity(), { target: { value: 'Walking, brisk (3.5–3.9 mph)' } });
  fireEvent.change(duration(), { target: { value: '30' } });
  expect(calories()).toHaveValue(202);
  fireEvent.change(duration(), { target: { value: '60' } });
  expect(calories()).toHaveValue(403);
  fireEvent.change(activity(), { target: { value: 'Jogging, general' } });
  expect(calories()).toHaveValue(630);
  fireEvent.click(screen.getByRole('button', { name: 'Add workout' }));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Jogging, general', durationMinutes: 60, calories: 630, estimateWeightKg: 80 }));
});

it('estimates strength from body weight in pounds and duration, not weight lifted', async () => {
  await db.userGoals.put({ id: 'active', dailyCalories: 2000, proteinG: 120, carbsG: 200, fatG: 60, fiberG: 30, micronutrientTargets: {}, weightUnit: 'lb', updatedAt: 1 });
  openLog();
  fireEvent.click(screen.getByRole('button', { name: /^strength$/i }));
  fireEvent.change(activity(), { target: { value: 'Bench press' } });
  fireEvent.change(duration(), { target: { value: '30' } });
  expect(calories()).toHaveValue(null);
  const bodyWeight = await screen.findByLabelText('Body weight (lb)');
  fireEvent.change(bodyWeight, { target: { value: '176.37' } });
  fireEvent.change(screen.getByLabelText(/Weight lifted/), { target: { value: '135' } });
  expect(calories()).toHaveValue(147);
  fireEvent.click(screen.getByRole('button', { name: 'Add workout' }));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ kind: 'strength', name: 'Bench press', durationMinutes: 30, sets: 3, reps: 10, calories: 147 }));
});

it('keeps a legacy label and recorded calories on edit and leaves Garmin read-only', async () => {
  workouts.push(
    { id: 'old', kind: 'cardio', name: 'Neighborhood loop', source: 'manual', date: '2026-10-04', durationMinutes: 30, calories: 220 },
    { id: 'garmin-example', kind: 'strength', name: 'Garmin lift', source: 'garmin', date: '2026-10-04', durationMinutes: 45, calories: 290 },
  );
  render(<LogAndHistory />);
  expect(screen.queryByText(/290 kcal recorded/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Garmin lift/ }));
  expect(screen.getByText(/290 kcal recorded/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Edit Garmin lift' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Neighborhood loop/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit Neighborhood loop' }));
  expect(activity()).toHaveDisplayValue('Neighborhood loop (saved entry)');
  expect(calories()).toHaveValue(220);
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: 'old', name: 'Neighborhood loop', calories: 220 }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});
