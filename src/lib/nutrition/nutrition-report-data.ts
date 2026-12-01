import { db } from '@/lib/db/opencalory-db';
import { getBoundProfileStorageId, isProfileDocumentLocked } from '@/lib/auth/profile-client';
import { db as trainingDb } from '@/lib/training/training-db';
import { sessionTitle } from '@/lib/training/session-title';
import { sessionDurationMinutes } from '@/lib/training/session-duration';
import { readCachedWorkouts } from '@/components/workouts/use-workouts';
import { buildNutritionReport, reportDates, reportNumber, type ReportNutrient, type ReportRange } from './nutrition-report';

export interface ReportOptions {
  range: ReportRange;
  nutrients: ReportNutrient[];
  diary: boolean;
  weight: boolean;
  workouts: boolean;
}

export async function readNutritionReport(options: ReportOptions) {
  const profile = getBoundProfileStorageId();
  const assertBound = () => {
    if (isProfileDocumentLocked() || getBoundProfileStorageId() !== profile) throw new Error('Profile session changed. Reload before creating a report.');
  };
  assertBound();
  const { range } = options;
  if (!reportDates(range)) return null;
  const { foodLogs, weightLogs, userGoals } = db;
  const { workoutSessions } = trainingDb;
  const within = <T extends { date: string }>(row: T) => row.date >= range.start && row.date <= range.end;
  const [food, weights, goals, sessions] = await Promise.all([
    foodLogs.where('date').between(range.start, range.end, true, true).toArray(),
    options.weight ? weightLogs.where('date').between(range.start, range.end, true, true).toArray() : undefined,
    options.weight ? userGoals.get('active') : undefined,
    options.workouts ? workoutSessions.where('date').between(range.start, range.end, true, true).filter(row => row.status === 'completed').toArray() : undefined,
  ]);
  assertBound();
  const workoutLine = (name: string, minutes?: number | null, calories?: number) => [name,
    minutes != null ? `${reportNumber(minutes)} min` : '', calories != null ? `${reportNumber(calories)} kcal burned` : '',
  ].filter(Boolean).join(' · ');
  const workouts = options.workouts ? [
    ...(sessions ?? []).map(session => ({ date: session.date, text: workoutLine(sessionTitle(session), sessionDurationMinutes(session)) })),
    ...readCachedWorkouts().filter(within).map(workout => ({ date: workout.date, text: workoutLine(workout.name, workout.durationMinutes, workout.calories) })),
  ] : undefined;
  return buildNutritionReport({
    range, nutrients: options.nutrients, diary: options.diary,
    food: food.sort((a, b) => a.createdAt - b.createdAt),
    weight: weights && { entries: weights.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt)), unit: goals?.weightUnit === 'lb' ? 'lb' : 'kg' },
    workouts,
  });
}
