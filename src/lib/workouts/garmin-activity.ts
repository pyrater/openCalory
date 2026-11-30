import { z } from 'zod';
import type { GarminWorkout } from './model';

export const garminActivityPageSize = 50;
const metric = z.number().nonnegative().nullish();
const activityPage = z.array(z.object({
  activityId: z.number().int().positive(),
  activityName: z.string().nullish(),
  activityType: z.object({ typeKey: z.string().nullish() }).nullish(),
  startTimeLocal: z.string(),
  duration: metric,
  distance: metric,
  calories: metric,
})).max(garminActivityPageSize);

export function decodeGarminActivities(payload: unknown): GarminWorkout[] | null {
  const parsed = activityPage.safeParse(payload);
  if (!parsed.success) return null;
  const workouts: GarminWorkout[] = [];
  for (const row of parsed.data) {
    // Use the activity's local calendar day, not its UTC day or the server's timezone.
    const date = row.startTimeLocal.slice(0, 10);
    if (!z.iso.date().safeParse(date).success) return null;
    const type = row.activityType?.typeKey;
    const name = (row.activityName?.trim() || type?.replaceAll('_', ' ') || 'Garmin activity').slice(0, 120);
    workouts.push({
      id: `garmin-${row.activityId}`, date, name, source: 'garmin',
      kind: type === 'strength_training' ? 'strength' : 'cardio',
      ...(row.duration == null ? {} : { durationMinutes: row.duration / 60 }),
      ...(row.distance == null ? {} : { distanceKm: row.distance / 1000 }),
      ...(row.calories == null ? {} : { calories: row.calories }),
    });
  }
  return workouts;
}
