import type { WorkoutSession, WorkoutSet } from '@/types/training';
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

/**
 * Agrupa por fecha las sesiones TERMINADAS con al menos una serie hecha.
 * Una sesión en curso no pinta el día hasta que se termina.
 */
export function buildDailyActivity(
  sessions: WorkoutSession[],
  sets: WorkoutSet[]
): Map<string, DayActivity> {
  const bySession = new Map<string, WorkoutSet[]>();
  for (const s of sets) {
    if (!s.completed) continue;
    const list = bySession.get(s.sessionId) ?? [];
    list.push(s);
    bySession.set(s.sessionId, list);
  }

  const days = new Map<string, DayActivity>();
  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const done = bySession.get(session.id) ?? [];
    if (done.length === 0) continue;
    const day = days.get(session.date) ?? { date: session.date, sets: 0, volumeKg: 0, routines: [] };
    day.sets += done.length;
    day.volumeKg += done.reduce((sum, s) => sum + (s.reps ?? 0) * (s.weightKg ?? 0), 0);
    day.routines.push(sessionTitle(session));
    days.set(session.date, day);
  }
  return days;
}

/** Twelve month grids with Monday-first rows and blanks only outside each month. */
export function buildYearGrid(today: string): Array<Array<Array<string | null>>> {
  const year = Number(today.slice(0, 4));
  return Array.from({ length: 12 }, (_, month) => {
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    const leading = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
    const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return Array.from({ length: Math.ceil((leading + count) / 7) }, (_, week) =>
      Array.from({ length: 7 }, (_, weekday) => {
        const day = week * 7 + weekday - leading + 1;
        return day < 1 || day > count ? null : `${prefix}-${String(day).padStart(2, '0')}`;
      })
    );
  });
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
  today: string
): ActivityStats {
  const from = `${today.slice(0, 4)}-01-01`;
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
