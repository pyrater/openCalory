import Dexie, { type Table } from 'dexie';
import type { CustomExercise, WorkoutRoutine, WorkoutSession, WorkoutSet } from '@/types/training';
import { getActiveProfile } from '@/lib/auth/profile-client';

/** Training data is local-only, profile-bound, and separate from nutrition sync/backup schemas. */
class TrainingDB extends Dexie {
  customExercises!: Table<CustomExercise, string>;
  workoutRoutines!: Table<WorkoutRoutine, string>;
  workoutSessions!: Table<WorkoutSession, string>;
  workoutSets!: Table<WorkoutSet, string>;
  constructor(name: string) {
    super(name);
    this.version(1).stores({ customExercises: 'id, name, createdAt, updatedAt', workoutRoutines: 'id, name, *weekdays, updatedAt', workoutSessions: 'id, date, status, routineId, updatedAt', workoutSets: 'id, sessionId, sessionExerciseId, exerciseId, date, completedAt' });
  }
}
const stores = new Map<string, TrainingDB>();
function activeStore(): TrainingDB {
  const profile = getActiveProfile();
  const key = profile && !profile.isOwner ? `profile_${profile.id}` : 'owner';
  let store = stores.get(key);
  if (!store) { store = new TrainingDB(key === 'owner' ? 'openCaloryTraining' : `openCaloryTraining_${key}`); stores.set(key, store); }
  return store;
}
/** Resolve the bound profile per access because modules may load before profile binding. */
export const db = new Proxy({} as TrainingDB, {
  get(_target, property) { const store = activeStore(); const value: unknown = Reflect.get(store, property, store); return typeof value === 'function' ? value.bind(store) : value; },
});
export const trainingDb = db;
export const trainingId = () => crypto.randomUUID();
