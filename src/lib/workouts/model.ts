import { z } from 'zod';

const name = z.string().trim().min(1).max(120);
const duration = z.number().positive().max(10080);
const calories = z.number().nonnegative().max(100_000);
export const manualWorkoutId = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).refine(id => !id.startsWith('garmin-'));
const base = { id: manualWorkoutId, date: z.iso.date(), name, source: z.literal('manual'),
  calories: calories.optional(), caloriesOverride: calories.optional(), estimateWeightKg: z.number().positive().max(1000).optional(),
  activityName: name.optional(), distanceKm: z.number().positive().max(10000).optional(),
  speedMph: z.number().positive().max(100).optional(), averageWatts: z.number().nonnegative().max(5000).optional(),
  resistance: z.number().nonnegative().max(10000).optional(), met: z.number().positive().max(30).optional() };
export const manualWorkoutSchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...base, kind: z.literal('cardio'), durationMinutes: duration }),
  z.strictObject({
    ...base, kind: z.literal('strength'), sets: z.number().int().min(1).max(999),
    reps: z.number().int().min(1).max(9999), weightKg: z.number().nonnegative().max(2000).optional(), durationMinutes: duration.optional(),
  }),
]);
export type ManualWorkout = z.infer<typeof manualWorkoutSchema>;
export interface GarminWorkout {
  id: string;
  date: string;
  name: string;
  source: 'garmin';
  kind: 'cardio' | 'strength';
  durationMinutes?: number;
  calories?: number;
  distanceKm?: number;
  sets?: number;
  reps?: number;
  weightKg?: number;
}
export type Workout = ManualWorkout | GarminWorkout;
