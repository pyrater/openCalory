import { trainingDb as db, trainingId as generateId } from '@/lib/training/training-db';
import { sessionDurationMinutes } from './session-duration';
import { manualWorkoutSchema, type ManualWorkout } from '@/lib/workouts/model';
import { isProfileDocumentLocked } from '@/lib/auth/profile-client';
import { z } from 'zod';
import { getTodayIsoDate } from '@/stores/logger-store';
import type { WeekdayKey } from '@/types/nutrition';
import type {
  CustomExercise,
  RoutineExercise,
  SessionExercise,
  WorkoutRoutine,
  WorkoutSession,
  WorkoutSet,
} from '@/types/training';

/**
 * Capa de datos del módulo de entrenamiento.
 *
 * Regla de oro: TODA acción del usuario escribe inmediatamente en Dexie
 * (IndexedDB). El middleware de sincronización (cloud-sync.ts) replica cada
 * escritura al servidor (Turso) si está configurado. No hay estado "sin
 * guardar": si la app se cierra a mitad de sesión, al volver está todo.
 */

export const DEFAULT_SCHEME = {
  sets: 3,
  repMin: 8,
  repMax: 12,
  restSec: 120,
  weightIncrementKg: 2.5,
} as const;

export type ExerciseScheme = Pick<
  RoutineExercise,
  'sets' | 'repMin' | 'repMax' | 'restSec' | 'weightIncrementKg'
>;

/**
 * updatedAt estrictamente creciente para un registro: garantiza que dos
 * ediciones en el mismo milisegundo se ordenan bien en "gana el más reciente".
 */
export function nextUpdatedAt(previous?: number, now = Date.now()): number {
  return previous !== undefined && previous >= now ? previous + 1 : now;
}

function sanitizeScheme(input: Partial<ExerciseScheme>): ExerciseScheme {
  const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  const sets = clampInt(input.sets, 1, 20, DEFAULT_SCHEME.sets);
  const repMin = clampInt(input.repMin, 1, 100, DEFAULT_SCHEME.repMin);
  const repMax = Math.max(repMin, clampInt(input.repMax, 1, 100, DEFAULT_SCHEME.repMax));
  const restSec = clampInt(input.restSec, 0, 1800, DEFAULT_SCHEME.restSec);
  const inc = Number(input.weightIncrementKg);
  const weightIncrementKg = Number.isFinite(inc)
    ? Math.min(50, Math.max(0, inc))
    : DEFAULT_SCHEME.weightIncrementKg;
  return { sets, repMin, repMax, restSec, weightIncrementKg };
}

// ---------------------------------------------------------------------------
// Ejercicios personalizados
// ---------------------------------------------------------------------------

export async function createCustomExercise(input: {
  name: string;
  primaryMuscles?: string[];
  equipment?: string[];
  category?: string;
}): Promise<CustomExercise> {
  const name = input.name.trim();
  if (!name) throw new Error('El ejercicio necesita un nombre');
  const now = Date.now();
  const exercise: CustomExercise = {
    id: `custom:${generateId()}`,
    name,
    nameEs: name,
    category: input.category ?? 'strength',
    equipment: input.equipment ?? [],
    primaryMuscles: input.primaryMuscles ?? [],
    secondaryMuscles: [],
    instructions: [],
    custom: true,
    createdAt: now,
    updatedAt: now,
  };
  await db.customExercises.put(exercise);
  return exercise;
}

// ---------------------------------------------------------------------------
// Rutinas
// ---------------------------------------------------------------------------

export function buildRoutineExercise(
  exercise: { exerciseId: string; exerciseName: string },
  scheme: Partial<ExerciseScheme> = {}
): RoutineExercise {
  return {
    id: generateId(),
    exerciseId: exercise.exerciseId,
    exerciseName: exercise.exerciseName,
    ...sanitizeScheme(scheme),
  };
}

export async function createRoutine(input: {
  name: string;
  weekdays?: WeekdayKey[];
  exercises?: RoutineExercise[];
  notes?: string;
}): Promise<WorkoutRoutine> {
  const now = Date.now();
  const routine: WorkoutRoutine = {
    id: generateId(),
    name: input.name.trim() || 'Rutina sin nombre',
    weekdays: input.weekdays ?? [],
    exercises: (input.exercises ?? []).map((ex) => ({ ...ex, ...sanitizeScheme(ex) })),
    notes: input.notes,
    createdAt: now,
    updatedAt: now,
  };
  await db.workoutRoutines.put(routine);
  return routine;
}

export function updateRoutine(
  id: string,
  patch: Partial<Omit<WorkoutRoutine, 'id' | 'createdAt' | 'updatedAt'>>
): Promise<WorkoutRoutine> {
  return db.transaction('rw', db.workoutRoutines, async () => {
    const existing = await db.workoutRoutines.get(id);
    if (!existing) throw new Error('Rutina no encontrada');
    const next: WorkoutRoutine = {
      ...existing,
      ...patch,
      exercises: (patch.exercises ?? existing.exercises).map((ex) => ({
        ...ex,
        ...sanitizeScheme(ex),
      })),
      updatedAt: nextUpdatedAt(existing.updatedAt),
    };
    await db.workoutRoutines.put(next);
    return next;
  });
}

/** Modifica la lista de ejercicios leyendo SIEMPRE la versión actual (sin carreras). */
async function mutateRoutineExercises(
  routineId: string,
  mutate: (list: RoutineExercise[]) => RoutineExercise[]
): Promise<WorkoutRoutine> {
  return db.transaction('rw', db.workoutRoutines, async () => {
    const existing = await db.workoutRoutines.get(routineId);
    if (!existing) throw new Error('Rutina no encontrada');
    return updateRoutine(routineId, { exercises: mutate(existing.exercises.slice()) });
  });
}

export function addRoutineExercise(
  routineId: string,
  exercise: { exerciseId: string; exerciseName: string },
  scheme: Partial<ExerciseScheme> = {}
): Promise<WorkoutRoutine> {
  return mutateRoutineExercises(routineId, (list) => [...list, buildRoutineExercise(exercise, scheme)]);
}

export function patchRoutineExercise(
  routineId: string,
  routineExerciseId: string,
  patch: Partial<Omit<RoutineExercise, 'id'>>
): Promise<WorkoutRoutine> {
  return mutateRoutineExercises(routineId, (list) =>
    list.map((ex) => (ex.id === routineExerciseId ? { ...ex, ...patch } : ex))
  );
}

export function removeRoutineExercise(routineId: string, routineExerciseId: string): Promise<WorkoutRoutine> {
  return mutateRoutineExercises(routineId, (list) => list.filter((ex) => ex.id !== routineExerciseId));
}

export function moveRoutineExercise(
  routineId: string,
  routineExerciseId: string,
  direction: -1 | 1
): Promise<WorkoutRoutine> {
  return mutateRoutineExercises(routineId, (list) => {
    const idx = list.findIndex((ex) => ex.id === routineExerciseId);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= list.length) return list;
    [list[idx], list[target]] = [list[target], list[idx]];
    return list;
  });
}

export async function deleteRoutine(id: string): Promise<void> {
  await db.workoutRoutines.delete(id);
}

export async function getRoutinesForWeekday(weekday: WeekdayKey): Promise<WorkoutRoutine[]> {
  const all = await db.workoutRoutines.toArray();
  return all
    .filter((r) => !r.archived && r.weekdays.includes(weekday))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

// ---------------------------------------------------------------------------
// Historial por ejercicio
// ---------------------------------------------------------------------------

/**
 * Series completadas de la última sesión (anterior a `excludeSessionId`) en la
 * que se hizo este ejercicio, ordenadas por número de serie.
 */
export async function getLastCompletedSetsForExercise(
  exerciseId: string,
  excludeSessionId?: string
): Promise<WorkoutSet[]> {
  const sets = await db.workoutSets.where('exerciseId').equals(exerciseId).toArray();
  const completed = sets.filter((s) => s.completed && s.sessionId !== excludeSessionId);
  if (completed.length === 0) return [];

  const bySession = new Map<string, WorkoutSet[]>();
  for (const s of completed) {
    const list = bySession.get(s.sessionId) ?? [];
    list.push(s);
    bySession.set(s.sessionId, list);
  }
  const latestKey = (list: WorkoutSet[]) =>
    Math.max(...list.map((s) => s.completedAt ?? s.updatedAt));
  let best: WorkoutSet[] | null = null;
  for (const list of bySession.values()) {
    if (
      !best ||
      list[0].date > best[0].date ||
      (list[0].date === best[0].date && latestKey(list) > latestKey(best))
    ) {
      best = list;
    }
  }
  return (best ?? []).slice().sort((a, b) => a.setIndex - b.setIndex);
}

function prefillFromPrevious(previous: WorkoutSet[], index: number) {
  const source = previous[index] ?? previous[previous.length - 1];
  return {
    weightKg: source?.weightKg ?? null,
    reps: source?.reps ?? null,
  };
}

function buildSet(
  session: Pick<WorkoutSession, 'id' | 'date'>,
  exercise: Pick<SessionExercise, 'id' | 'exerciseId'>,
  setIndex: number,
  values: { weightKg: number | null; reps: number | null },
  now: number
): WorkoutSet {
  return {
    id: generateId(),
    sessionId: session.id,
    sessionExerciseId: exercise.id,
    exerciseId: exercise.exerciseId,
    date: session.date,
    setIndex,
    reps: values.reps,
    weightKg: values.weightKg,
    rpe: null,
    completed: false,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// Sesiones
// ---------------------------------------------------------------------------

export async function getActiveSession(): Promise<WorkoutSession | undefined> {
  const active = await db.workoutSessions.where('status').equals('active').toArray();
  return active.sort((a, b) => b.startedAt - a.startedAt)[0];
}

/**
 * Empieza una sesión (de una rutina o libre). Si ya hay una sesión activa la
 * devuelve en lugar de crear otra. Las series se crean ya precargadas con los
 * pesos y repeticiones de la sesión anterior de cada ejercicio.
 */
export async function startSession(
  input: { routineId?: string | null; date?: string; now?: number } = {}
): Promise<WorkoutSession> {
  const existing = await getActiveSession();
  if (existing) return existing;

  const now = input.now ?? Date.now();
  const routine = input.routineId ? await db.workoutRoutines.get(input.routineId) : undefined;
  const session: WorkoutSession = {
    id: generateId(),
    routineId: routine?.id ?? null,
    routineName: routine?.name ?? 'Workout',
    date: input.date ?? getTodayIsoDate(),
    status: 'active',
    startedAt: now,
    finishedAt: null,
    exercises: (routine?.exercises ?? []).map((ex, order) => ({
      id: generateId(),
      exerciseId: ex.exerciseId,
      exerciseName: ex.exerciseName,
      order,
      targetSets: ex.sets,
      repMin: ex.repMin,
      repMax: ex.repMax,
      restSec: ex.restSec,
      weightIncrementKg: ex.weightIncrementKg,
      notes: ex.notes,
    })),
    createdAt: now,
    updatedAt: now,
  };

  const sets: WorkoutSet[] = [];
  for (const ex of session.exercises) {
    const previous = await getLastCompletedSetsForExercise(ex.exerciseId);
    for (let i = 0; i < ex.targetSets; i++) {
      sets.push(buildSet(session, ex, i, prefillFromPrevious(previous, i), now));
    }
  }

  await db.transaction('rw', db.workoutSessions, db.workoutSets, async () => {
    await db.workoutSessions.put(session);
    if (sets.length > 0) await db.workoutSets.bulkPut(sets);
  });
  return session;
}

function patchSession(
  sessionId: string,
  mutate: (session: WorkoutSession) => WorkoutSession
): Promise<WorkoutSession> {
  return db.transaction('rw', db.workoutSessions, async () => {
    const existing = await db.workoutSessions.get(sessionId);
    if (!existing) throw new Error('Sesión no encontrada');
    const next = { ...mutate(existing), updatedAt: nextUpdatedAt(existing.updatedAt) };
    await db.workoutSessions.put(next);
    return next;
  });
}

export async function updateSessionNotes(sessionId: string, notes: string): Promise<void> {
  await patchSession(sessionId, (s) => ({ ...s, notes }));
}

export async function renameSession(sessionId: string, title: string): Promise<void> {
  await patchSession(sessionId, (session) => ({ ...session, title: title.trim().slice(0, 80) || undefined }));
}

type HistoryEdit =
  | { date: string; title: string; notes: string; sets: { id: string; patch: SetPatch }[] }
  | { activity: ManualWorkout };

export async function editCompletedSession(sessionId: string, edit: HistoryEdit): Promise<void> {
  if (isProfileDocumentLocked()) throw new Error('Profile session changed. Reload before editing.');
  const date = z.iso.date().parse('activity' in edit ? edit.activity.date : edit.date);
  await db.transaction('rw', db.workoutSessions, db.workoutSets, async () => {
    const existing = await db.workoutSessions.get(sessionId);
    if (isProfileDocumentLocked()) throw new Error('Profile session changed. Reload before editing.');
    if (existing?.status !== 'completed') throw new Error('This completed workout is no longer available.');

    const changes = 'activity' in edit ? [] : edit.sets;
    const updatedActivity = 'activity' in edit ? manualWorkoutSchema.parse(edit.activity) : null;
    if (updatedActivity && !existing.activities?.some((activity) => activity.id === updatedActivity.id)) {
      throw new Error('This exercise is no longer in the workout.');
    }
    const dateChanged = date !== existing.date;
    const activities = existing.activities?.map((activity) => updatedActivity && updatedActivity.id === activity.id
      ? updatedActivity : dateChanged ? { ...activity, date } : activity);
    if (dateChanged || changes.length) {
      const sets = await db.workoutSets.where('sessionId').equals(sessionId).toArray();
      const byId = new Map(changes.map(({ id, patch }) => [id, patch]));
      const setIds = new Set(sets.map(set => set.id));
      if (changes.some(({ id }) => !setIds.has(id))) throw new Error('A set is no longer in the workout.');
      const updated = sets.filter((set) => dateChanged || byId.has(set.id)).map((set) => ({ ...applySetPatch(set, byId.get(set.id) ?? {}), date }));
      if (updated.length) await db.workoutSets.bulkPut(updated);
    }
    if (isProfileDocumentLocked()) throw new Error('Profile session changed. Reload before editing.');
    await db.workoutSessions.put({
      ...existing, date, activities,
      ...('activity' in edit ? {} : { title: edit.title.trim().slice(0, 80) || undefined, notes: edit.notes.trim() || undefined }),
      updatedAt: nextUpdatedAt(existing.updatedAt),
    });
  });
}

export async function saveSessionActivity(sessionId: string, activity: ManualWorkout): Promise<void> {
  await db.transaction('rw', db.workoutSessions, db.workoutSets, async () => {
    let dateChanged = false;
    const saved = await patchSession(sessionId, (session) => {
      if (session.status !== 'active') throw new Error('This session is already finished.');
      const entry = manualWorkoutSchema.parse(activity);
      dateChanged = entry.date !== session.date;
      const activities = (session.activities ?? []).map((existing) => existing.id === entry.id
        ? entry
        : dateChanged ? { ...existing, date: entry.date } : existing);
      if (!activities.some((existing) => existing.id === entry.id)) activities.push(entry);
      return { ...session, date: entry.date, activities };
    });
    if (dateChanged) {
      await db.workoutSets.where('sessionId').equals(sessionId).modify((set) => {
        set.date = saved.date;
        set.updatedAt = nextUpdatedAt(set.updatedAt);
      });
    }
  });
}

export async function removeSessionActivity(sessionId: string, activityId: string): Promise<void> {
  await patchSession(sessionId, (session) => {
    if (session.status !== 'active') throw new Error('This session is already finished.');
    return { ...session, activities: session.activities?.filter((entry) => entry.id !== activityId) };
  });
}

export function sessionActivityCalories(activities: readonly ManualWorkout[] = []): number | undefined {
  const known = activities.flatMap((activity) => activity.calories === undefined ? [] : [activity.calories]);
  return known.length ? known.reduce((sum, calories) => sum + calories, 0) : undefined;
}

export async function updateSessionExerciseNotes(
  sessionId: string,
  sessionExerciseId: string,
  notes: string
): Promise<void> {
  await patchSession(sessionId, (s) => ({
    ...s,
    exercises: s.exercises.map((ex) => (ex.id === sessionExerciseId ? { ...ex, notes } : ex)),
  }));
}

export async function addExerciseToSession(
  sessionId: string,
  exercise: { exerciseId: string; exerciseName: string },
  scheme: Partial<ExerciseScheme> = {}
): Promise<SessionExercise> {
  const clean = sanitizeScheme(scheme);
  const now = Date.now();
  let added: SessionExercise | null = null;
  const session = await patchSession(sessionId, (s) => {
    added = {
      id: generateId(),
      exerciseId: exercise.exerciseId,
      exerciseName: exercise.exerciseName,
      order: s.exercises.reduce((max, e) => Math.max(max, e.order), -1) + 1,
      targetSets: clean.sets,
      repMin: clean.repMin,
      repMax: clean.repMax,
      restSec: clean.restSec,
      weightIncrementKg: clean.weightIncrementKg,
    };
    return { ...s, exercises: [...s.exercises, added] };
  });
  const sessionExercise = added as unknown as SessionExercise;
  const previous = await getLastCompletedSetsForExercise(exercise.exerciseId, sessionId);
  const sets = Array.from({ length: clean.sets }, (_, i) =>
    buildSet(session, sessionExercise, i, prefillFromPrevious(previous, i), now)
  );
  await db.workoutSets.bulkPut(sets);
  return sessionExercise;
}

export async function removeExerciseFromSession(
  sessionId: string,
  sessionExerciseId: string
): Promise<void> {
  await db.transaction('rw', db.workoutSessions, db.workoutSets, async () => {
    await patchSession(sessionId, (s) => ({
      ...s,
      exercises: s.exercises.filter((ex) => ex.id !== sessionExerciseId),
    }));
    const setIds = await db.workoutSets
      .where('sessionId')
      .equals(sessionId)
      .filter((set) => set.sessionExerciseId === sessionExerciseId)
      .primaryKeys();
    await db.workoutSets.bulkDelete(setIds);
  });
}

export async function moveSessionExercise(
  sessionId: string,
  sessionExerciseId: string,
  direction: -1 | 1
): Promise<void> {
  await patchSession(sessionId, (s) => {
    const ordered = s.exercises.slice().sort((a, b) => a.order - b.order);
    const idx = ordered.findIndex((e) => e.id === sessionExerciseId);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= ordered.length) return s;
    [ordered[idx], ordered[target]] = [ordered[target], ordered[idx]];
    return { ...s, exercises: ordered.map((e, order) => ({ ...e, order })) };
  });
}

export async function getExerciseSets(exerciseId: string): Promise<WorkoutSet[]> {
  return db.workoutSets.where('exerciseId').equals(exerciseId).toArray();
}

export async function getSessionSets(sessionId: string): Promise<WorkoutSet[]> {
  const sets = await db.workoutSets.where('sessionId').equals(sessionId).toArray();
  return sets.sort((a, b) => a.setIndex - b.setIndex || a.createdAt - b.createdAt);
}

/** Añade una serie copiando el peso/reps de la última serie de ese ejercicio. */
export async function addSet(sessionId: string, sessionExerciseId: string): Promise<WorkoutSet> {
  const session = await db.workoutSessions.get(sessionId);
  if (!session) throw new Error('Sesión no encontrada');
  const exercise = session.exercises.find((e) => e.id === sessionExerciseId);
  if (!exercise) throw new Error('Ejercicio no encontrado en la sesión');
  const existing = (await getSessionSets(sessionId)).filter(
    (s) => s.sessionExerciseId === sessionExerciseId
  );
  const last = existing[existing.length - 1];
  const nextIndex = existing.reduce((max, s) => Math.max(max, s.setIndex), -1) + 1;
  const set = buildSet(
    session,
    exercise,
    nextIndex,
    { weightKg: last?.weightKg ?? null, reps: last?.reps ?? null },
    Date.now()
  );
  await db.workoutSets.put(set);
  return set;
}

export type SetPatch = Partial<Pick<WorkoutSet, 'reps' | 'weightKg' | 'rpe' | 'note'>>;

function cleanNumber(value: unknown, min: number, max: number, decimals: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const factor = 10 ** decimals;
  return Math.min(max, Math.max(min, Math.round(n * factor) / factor));
}

/**
 * Lee-modifica-escribe dentro de una transacción rw: Dexie serializa las
 * transacciones sobre la misma tabla, así que tres ediciones simultáneas
 * (peso, reps y RPE) nunca se pisan entre sí.
 */
function mutateSet(setId: string, mutate: (set: WorkoutSet) => WorkoutSet): Promise<WorkoutSet> {
  return db.transaction('rw', db.workoutSets, async () => {
    const existing = await db.workoutSets.get(setId);
    if (!existing) throw new Error('Serie no encontrada');
    const next = mutate(existing);
    await db.workoutSets.put(next);
    return next;
  });
}

export function updateSet(setId: string, patch: SetPatch): Promise<WorkoutSet> {
  return mutateSet(setId, (existing) => applySetPatch(existing, patch));
}

function applySetPatch(existing: WorkoutSet, patch: SetPatch): WorkoutSet {
  const next: WorkoutSet = { ...existing, updatedAt: nextUpdatedAt(existing.updatedAt) };
  if ('reps' in patch) next.reps = cleanNumber(patch.reps, 0, 1000, 0);
  if ('weightKg' in patch) next.weightKg = cleanNumber(patch.weightKg, 0, 2000, 2);
  if ('rpe' in patch) next.rpe = cleanNumber(patch.rpe, 1, 10, 1);
  if ('note' in patch) next.note = patch.note?.trim() ? patch.note : undefined;
  return next;
}

export function setSetCompleted(
  setId: string,
  completed: boolean,
  now = Date.now()
): Promise<WorkoutSet> {
  return mutateSet(setId, (existing) => ({
    ...existing,
    completed,
    completedAt: completed ? now : null,
    updatedAt: nextUpdatedAt(existing.updatedAt, now),
  }));
}

export async function deleteSet(setId: string): Promise<void> {
  await db.workoutSets.delete(setId);
}

export interface SessionSummary {
  title?: string;
  completedSets: number;
  discardedSets: number;
  totalReps: number;
  volumeKg: number;
  durationMin: number;
  activityCalories?: number;
}

export function computeVolumeKg(sets: Pick<WorkoutSet, 'reps' | 'weightKg' | 'completed'>[]): number {
  return sets.reduce(
    (sum, s) => (s.completed ? sum + (s.reps ?? 0) * (s.weightKg ?? 0) : sum),
    0
  );
}

/**
 * Termina la sesión: solo cuentan las series marcadas como hechas; las que no
 * se marcaron se descartan para no ensuciar el historial ni las progresiones.
 */
export async function finishSession(
  sessionId: string,
  now = Date.now()
): Promise<SessionSummary> {
  let summary: SessionSummary = {
    completedSets: 0,
    discardedSets: 0,
    totalReps: 0,
    volumeKg: 0,
    durationMin: 0,
  };
  await db.transaction('rw', db.workoutSessions, db.workoutSets, async () => {
    const session = await db.workoutSessions.get(sessionId);
    if (!session) throw new Error('Sesión no encontrada');
    const sets = await db.workoutSets.where('sessionId').equals(sessionId).toArray();
    const pending = sets.filter((s) => !s.completed);
    const done = sets.filter((s) => s.completed);
    if (pending.length > 0) {
      await db.workoutSets.bulkDelete(pending.map((s) => s.id));
    }
    await db.workoutSessions.put({
      ...session,
      status: 'completed',
      finishedAt: now,
      updatedAt: nextUpdatedAt(session.updatedAt, now),
    });
    summary = {
      completedSets: done.length,
      discardedSets: pending.length,
      totalReps: done.reduce((sum, s) => sum + (s.reps ?? 0), 0),
      volumeKg: computeVolumeKg(done),
      durationMin: sessionDurationMinutes({ ...session, finishedAt: now }) ?? 0,
      activityCalories: sessionActivityCalories(session.activities),
    };
  });
  return summary;
}

/** Borra una sesión y todas sus series (descartar o eliminar del historial). */
export async function deleteSession(sessionId: string): Promise<void> {
  await db.transaction('rw', db.workoutSessions, db.workoutSets, async () => {
    const setIds = await db.workoutSets.where('sessionId').equals(sessionId).primaryKeys();
    await db.workoutSets.bulkDelete(setIds);
    await db.workoutSessions.delete(sessionId);
  });
}

/** Drop an untouched manual draft without racing a save from the workout screen. */
export async function discardEmptySession(sessionId: string): Promise<void> {
  const { workoutSessions, workoutSets } = db;
  await db.transaction('rw', workoutSessions, workoutSets, async () => {
    const session = await workoutSessions.get(sessionId);
    if (!session || session.status !== 'active' || session.routineId || session.exercises.length ||
        session.activities?.length || session.notes?.trim() || session.title?.trim()) return;
    if (await workoutSets.where('sessionId').equals(sessionId).count()) return;
    await workoutSessions.delete(sessionId);
  });
}
