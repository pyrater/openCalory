import type { WorkoutSession, WorkoutSet } from '@/types/training';
import type { Workout } from '@/lib/workouts/model';
import { addDaysIso, startOfWeekIso } from './weekdays';
import { sessionTitle } from './session-title';

/** Actividad de entrenamiento de un día, para el calendario tipo GitHub. */
export interface DayActivity {
  date: string;
  sets: number;
  volumeKg: number;
  routines: string[];
}

export type ActivityLevel = 0 | 1 | 2 | 3 | 4;

/** Intensidad del color según las series hechas ese día. */
export function activityLevel(sets: number): ActivityLevel {
  if (sets <= 0) return 0;
  if (sets <= 8) return 1;
  if (sets <= 15) return 2;
  if (sets <= 22) return 3;
  return 4;
}

function strengthTotals(workout: Workout) {
  const sets = workout.kind === 'strength' ? workout.sets ?? 0 : 0;
  const volumeKg = workout.kind === 'strength' ? sets * (workout.reps ?? 0) * (workout.weightKg ?? 0) : 0;
  return { sets, volumeKg };
}

/** Aggregate logged workouts and completed sessions with actual activity by local date. */
export function buildDailyActivity(
  sessions: readonly WorkoutSession[],
  sets: readonly WorkoutSet[],
  workouts: readonly Workout[] = []
): Map<string, DayActivity> {
  const bySession = new Map<string, WorkoutSet[]>();
  for (const s of sets) {
    if (!s.completed) continue;
    const list = bySession.get(s.sessionId) ?? [];
    list.push(s);
    bySession.set(s.sessionId, list);
  }

  const days = new Map<string, DayActivity>();
  const add = (date: string, name: string, sets: number, volumeKg: number) => {
    const day = days.get(date) ?? { date, sets: 0, volumeKg: 0, routines: [] };
    day.sets += sets;
    day.volumeKg += volumeKg;
    day.routines.push(name);
    days.set(date, day);
  };
  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const done = bySession.get(session.id) ?? [];
    const activities = session.activities ?? [];
    if (done.length === 0 && activities.length === 0) continue;
    let count = done.length;
    let volumeKg = done.reduce((sum, s) => sum + (s.reps ?? 0) * (s.weightKg ?? 0), 0);
    for (const item of activities) {
      const totals = strengthTotals(item);
      count += totals.sets;
      volumeKg += totals.volumeKg;
    }
    add(session.date, sessionTitle(session), count, volumeKg);
  }
  for (const workout of workouts) {
    const totals = strengthTotals(workout);
    add(workout.date, workout.name, totals.sets, totals.volumeKg);
  }
  return days;
}

/**
 * Columnas de semanas (lunes a domingo) que terminan en la semana de `today`.
 * Los días futuros son `null`.
 */
export function buildYearGrid(today: string, weeks = 53): Array<Array<string | null>> {
  const firstMonday = addDaysIso(startOfWeekIso(today), -7 * (weeks - 1));
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const date = addDaysIso(firstMonday, w * 7 + d);
      return date > today ? null : date;
    })
  );
}

export interface ActivityStats {
  /** Días entrenados dentro del periodo mostrado. */
  daysTrained: number;
  thisWeek: number;
  /** Semanas seguidas con al menos un entreno (la actual, aún vacía, no la rompe). */
  currentWeekStreak: number;
  bestWeekStreak: number;
}

export function computeActivityStats(
  activity: Map<string, DayActivity>,
  today: string,
  weeks = 53
): ActivityStats {
  const from = addDaysIso(startOfWeekIso(today), -7 * (weeks - 1));
  const thisMonday = startOfWeekIso(today);
  const trainedWeeks = new Set<string>();
  let daysTrained = 0;
  let thisWeek = 0;

  for (const date of activity.keys()) {
    if (date > today) continue;
    const monday = startOfWeekIso(date);
    trainedWeeks.add(monday);
    if (date >= from) daysTrained++;
    if (monday === thisMonday) thisWeek++;
  }

  let currentWeekStreak = 0;
  let cursor = trainedWeeks.has(thisMonday) ? thisMonday : addDaysIso(thisMonday, -7);
  while (trainedWeeks.has(cursor)) {
    currentWeekStreak++;
    cursor = addDaysIso(cursor, -7);
  }

  let bestWeekStreak = 0;
  let run = 0;
  let previous: string | null = null;
  for (const monday of [...trainedWeeks].sort()) {
    run = previous !== null && addDaysIso(previous, 7) === monday ? run + 1 : 1;
    bestWeekStreak = Math.max(bestWeekStreak, run);
    previous = monday;
  }

  return { daysTrained, thisWeek, currentWeekStreak, bestWeekStreak };
}
