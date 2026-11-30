import type { ManualWorkout } from './model';

interface ActivityPreset {
  name: string;
  met: number;
}

interface ActivityGroup {
  label: string;
  activities: readonly ActivityPreset[];
}

function group(label: string, rows: readonly (readonly [string, number])[]): ActivityGroup {
  return { label, activities: rows.map(([name, met]) => ({ name, met })) };
}

// Standard METs from the 2024 Adult Compendium: https://pacompendium.com/adult-compendium/
// Individual lifts without their own MET use the general resistance-training value (02054).
export const activityCatalog: Record<ManualWorkout['kind'], readonly ActivityGroup[]> = {
  cardio: [
    group('Walking & hiking', [
      ['Walking, slow (2–2.4 mph)', 2.8], ['Walking, easy (2.5 mph)', 3],
      ['Walking, moderate (2.8–3.4 mph)', 3.8], ['Walking, brisk (3.5–3.9 mph)', 4.8],
      ['Walking, very brisk (4–4.4 mph)', 5.5], ['Walking the dog', 3],
      ['Hiking, cross-country', 6], ['Backpacking with a daypack', 7.8],
      ['Stair climbing, slow', 4.5], // 17133
    ]),
    group('Running', [
      ['Jogging, general', 7.5], ['Jogging, in place', 4.8],
      ['Running (4–4.2 mph)', 6.5], ['Running (5–5.2 mph)', 8.5], ['Running (5.5–5.8 mph)', 9],
      ['Running (6–6.3 mph)', 9.3], ['Running (6.7 mph)', 10.5], ['Running (7 mph)', 11],
      ['Running (7.5 mph)', 11.8], ['Running (8 mph)', 12], ['Running (8.6 mph)', 12.5], ['Running (9 mph)', 13],
      ['Running (10 mph)', 14.8], ['Running (11 mph)', 16.8], ['Running, cross-country', 9.3],
      ['Running upstairs', 15], ['Running uphill (6 mph, 5% incline)', 13.3],
    ]),
    group('Cycling', [
      ['Cycling, leisure (under 10 mph)', 4], ['Cycling, light (10–11.9 mph)', 6.8],
      ['Cycling, moderate (12–13.9 mph)', 8], ['Cycling, vigorous (14–15.9 mph)', 10],
      ['Cycling, racing without drafting (16–19 mph)', 12], ['Cycling, racing without drafting (over 20 mph)', 16.8],
      ['Cycling, commuting (self-selected pace)', 6.8],
      ['Mountain biking', 8.5], ['Stationary bike, light (25–30 W)', 3.5],
      ['Stationary bike, general', 6.8], ['Stationary bike (101–125 W)', 6.8],
    ]),
    group('Gym, classes & mobility', [
      ['Elliptical, moderate', 5], ['Elliptical, vigorous', 9], ['Stair machine', 9.3],
      ['Indoor rowing, moderate (under 100 W)', 5], ['Indoor rowing, vigorous (100–149 W)', 7.5],
      ['Circuit training, moderate', 5], ['Circuit training, vigorous', 7.5],
      ['HIIT, vigorous', 11], ['Calisthenics, moderate', 3.8], ['Calisthenics, vigorous', 7.5],
      ['Pilates', 2.8], ['Hatha yoga', 2.3], ['Light stretching', 2.3], ['Ballroom dance, recreational', 6],
      ['Vinyasa yoga', 2.7], ['Zumba, group class', 6.5], ['Zumba, home video', 5.5],
      ['Jump rope, slow (under 100 skips/min)', 8.3], ['Jump rope, moderate (100–120 skips/min)', 11.8],
      ['Jump rope, fast (120–160 skips/min)', 12.3],
    ]),
    group('Swimming & paddling', [
      ['Swimming, leisurely', 6], ['Swimming laps, easy freestyle', 5.8],
      ['Swimming laps, vigorous freestyle', 9.8], ['Water aerobics', 5.5], ['Kayaking, moderate', 5],
      ['Swimming, backstroke (recreational)', 4.8], ['Swimming, backstroke (training)', 9.5],
      ['Swimming, breaststroke (recreational)', 5.3], ['Swimming, breaststroke (training)', 10.3],
      ['Swimming, butterfly', 13.8], ['Stand-up paddleboarding, general', 6.5],
    ]),
    group('Sports', [
      ['Basketball, game', 8], ['Golf, general', 4.5], ['Soccer, casual', 7],
      ['Table tennis', 4], ['Tennis, singles', 8], ['Volleyball, beach', 8],
      ['Tennis, doubles', 4.5], ['Badminton, recreational', 5.5], ['Badminton, competitive', 7],
      ['Boxing, punching bag', 5.8], ['Boxing, sparring', 7.8], ['Kickboxing', 7.3],
      ['Hockey, ice', 8], ['Football, flag', 8], ['Racquetball, general', 7], ['Squash, general', 7.3],
      ['Softball or baseball, moderate', 5], ['Rock climbing, low to moderate difficulty', 5.8],
      ['Inline skating, recreational (9 mph)', 7.5],
    ]),
    group('Winter activities', [
      ['Downhill skiing or snowboarding, moderate (active time)', 6.3], ['Snowshoeing, moderate', 5.3],
      ['Snowshoeing, vigorous', 10], ['Snowboarding, recreational, moderate', 7.5],
    ]),
    group('Yard work', [
      ['Gardening, moderate', 3.8], ['Mowing the lawn, walking (moderate)', 5.5], ['Mowing the lawn, riding', 2.5],
    ]),
  ],
  strength: [
    group('Strength sessions', [
      ['Weight training, general', 3.5], ['Weight training, vigorous', 6],
      ['Bodyweight training, general', 3], ['Bodyweight training, high intensity', 6.5],
    ]),
    group('Upper body', [
      ['Bench press', 3.5], ['Incline bench press', 3.5], ['Dumbbell chest press', 3.5],
      ['Overhead press', 3.5], ['Lateral raise', 3.5], ['Barbell row', 3.5], ['Dumbbell row', 3.5],
      ['Lat pulldown', 3.5], ['Seated cable row', 3.5], ['Biceps curl', 3.5],
      ['Triceps extension', 3.5], ['Triceps pushdown', 3.5], ['Pull-up', 3.8], ['Chin-up', 3.8],
      ['Push-up', 3], ['Dip', 3.8],
    ]),
    group('Lower body & core', [
      ['Squat', 5], ['Front squat', 5], ['Deadlift', 5], ['Romanian deadlift', 5],
      ['Bodyweight squat', 3], ['Lunge', 3], ['Leg press', 3.5], ['Leg curl', 3.5],
      ['Leg extension', 3.5], ['Calf raise', 3.5], ['Crunch', 2.8], ['Plank', 2.8],
    ]),
  ],
};

export function findActivity(kind: ManualWorkout['kind'], name: string) {
  return activityCatalog[kind].flatMap(group => group.activities).find(activity => activity.name === name);
}

function searchWords(text: string) {
  return text.toLowerCase().match(/\d+(?:\.\d+)?|[a-z]+/g) ?? [];
}

export function filterActivities(kind: ManualWorkout['kind'], query: string) {
  const terms = searchWords(query);
  if (!terms.length) return activityCatalog[kind];
  return activityCatalog[kind].map(({ label, activities }) => ({
    label,
    activities: activities.filter(({ name }) => {
      const words = searchWords(`${name} ${label === 'Running' ? 'run jog' : label === 'Cycling' ? 'bike bicycle biking' : ''}`);
      return terms.every(term => words.some(word => /^\d/.test(term) ? word === term : word.startsWith(term)));
    }),
  })).filter(group => group.activities.length > 0);
}

export const MAX_WORKOUT_CALORIES = 100_000;
export const MAX_WORKOUT_MINUTES = 10_080;

export function isWorkoutBodyWeight(weightKg: number | undefined): weightKg is number {
  return weightKg !== undefined && Number.isFinite(weightKg) && weightKg > 0 && weightKg <= 1000;
}

export function estimateWorkoutCalories(met: number | undefined, minutes: number, weightKg: number | undefined) {
  if (!met || !Number.isFinite(minutes) || minutes <= 0 || minutes > MAX_WORKOUT_MINUTES || !isWorkoutBodyWeight(weightKg)) return undefined;
  // Gross energy: 3.5 mL O₂/kg/min per MET and approximately 5 kcal per liter O₂.
  const kcal = Math.round(met * 3.5 * weightKg * minutes / 200);
  return kcal <= MAX_WORKOUT_CALORIES ? kcal : undefined;
}
