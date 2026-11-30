import { z } from 'zod';
import type { ManualWorkout } from './model';

const presetSchema = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),
  name: z.string().trim().min(1).max(120),
  kind: z.enum(['cardio', 'strength']),
  activityName: z.string().trim().min(1).max(120).optional(),
  distanceKm: z.number().positive().max(10000).optional(),
  speedMph: z.number().positive().max(100).optional(),
  averageWatts: z.number().nonnegative().max(5000).optional(),
  resistance: z.number().nonnegative().max(10000).optional(),
  durationMinutes: z.number().positive().max(10080).optional(),
  met: z.number().positive().max(30).optional(),
  caloriesOverride: z.number().nonnegative().max(100000).optional(),
});
export type WorkoutPreset = z.infer<typeof presetSchema>;
const PRESETS_KEY = 'opencalory.workout-presets.v1';

/** Read reusable user presets from browser-local storage. */
export function readWorkoutPresets(): WorkoutPreset[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PRESETS_KEY) ?? '[]');
    const result = z.array(presetSchema).safeParse(parsed);
    return result.success ? result.data : [];
  } catch {
    return [];
  }
}

/** Upsert one validated preset; presets remain local to this browser. */
export function saveWorkoutPreset(input: unknown): WorkoutPreset[] {
  const preset = presetSchema.parse(input);
  const presets = readWorkoutPresets().filter(item => item.id !== preset.id);
  presets.push(preset);
  localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  return presets;
}

export function deleteWorkoutPreset(id: string): WorkoutPreset[] {
  const presets = readWorkoutPresets().filter(item => item.id !== id);
  localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
  return presets;
}

/** Convert saved exercise details into an editable manual workout draft. */
export function workoutFromPreset(preset: WorkoutPreset, id: string, date: string): Partial<ManualWorkout> {
  return {
    ...preset, id, date, name: preset.name, source: 'manual',
    ...(preset.kind === 'cardio' ? { kind: 'cardio' as const, durationMinutes: preset.durationMinutes ?? 1 } : { kind: 'strength' as const, sets: 1, reps: 1 }),
  };
}
