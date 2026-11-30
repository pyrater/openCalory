import type { InStatement } from '@libsql/client';
import { ensureServerSchema, getLibsqlClient } from '@/lib/db/server-db';
import type { GarminWorkout, ManualWorkout, Workout } from './model';

export async function readWorkouts(): Promise<Workout[]> {
  await ensureServerSchema();
  const result = await getLibsqlClient().execute('SELECT data FROM workout_logs ORDER BY date DESC, id');
  return result.rows.map(row => JSON.parse(String(row.data)) as Workout);
}

export async function saveManualWorkouts(workouts: ManualWorkout[], deletedIds: string[]): Promise<void> {
  await ensureServerSchema();
  const edits: InStatement[] = workouts.map(workout => ({
    sql: `INSERT INTO workout_logs(id,date,source,data) VALUES(?,?,'manual',?)
      ON CONFLICT(id) DO UPDATE SET date=excluded.date,data=excluded.data WHERE workout_logs.source='manual'`,
    args: [workout.id, workout.date, JSON.stringify(workout)],
  }));
  for (const id of deletedIds) edits.push({ sql: "DELETE FROM workout_logs WHERE id=? AND source='manual'", args: [id] });
  if (edits.length) await getLibsqlClient().batch(edits, 'write');
}

export async function importGarminWorkouts(workouts: GarminWorkout[]): Promise<number> {
  await ensureServerSchema();
  if (!workouts.length) return 0;
  const results = await getLibsqlClient().batch(workouts.map(workout => ({
    sql: "INSERT INTO workout_logs(id,date,source,data) VALUES(?,?,'garmin',?) ON CONFLICT(id) DO NOTHING",
    args: [workout.id, workout.date, JSON.stringify(workout)],
  })), 'write');
  return results.reduce((total, result) => total + result.rowsAffected, 0);
}
