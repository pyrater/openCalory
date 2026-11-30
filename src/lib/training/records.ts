import type { WorkoutSet } from '@/types/training';

/** 1RM estimado (fórmula de Epley). Con 1 rep es el propio peso. */
export function estimateOneRepMax(weightKg: number | null, reps: number | null): number {
  const w = weightKg ?? 0;
  const r = reps ?? 0;
  if (w <= 0 || r <= 0) return 0;
  if (r === 1) return w;
  return Math.round(w * (1 + r / 30) * 10) / 10;
}

export type RecordKind = 'e1rm' | 'weight' | 'reps' | 'volume';

export const RECORD_LABELS: Record<RecordKind, string> = {
  e1rm: '1RM estimado',
  weight: 'Peso máximo',
  reps: 'Más reps con este peso',
  volume: 'Mejor serie (kg×reps)',
};

export interface ExerciseRecords {
  bestE1rm: { value: number; set: WorkoutSet } | null;
  heaviest: { value: number; set: WorkoutSet } | null;
  bestSetVolume: { value: number; set: WorkoutSet } | null;
  mostReps: { value: number; set: WorkoutSet } | null;
  bestSessionVolume: { value: number; date: string; sessionId: string } | null;
  totalSets: number;
  totalSessions: number;
}

function isCountable(s: WorkoutSet): boolean {
  return s.completed && (s.reps ?? 0) > 0;
}

export function computeExerciseRecords(sets: WorkoutSet[]): ExerciseRecords {
  const done = sets.filter(isCountable);
  const records: ExerciseRecords = {
    bestE1rm: null,
    heaviest: null,
    bestSetVolume: null,
    mostReps: null,
    bestSessionVolume: null,
    totalSets: done.length,
    totalSessions: new Set(done.map((s) => s.sessionId)).size,
  };
  const sessionVolume = new Map<string, { value: number; date: string }>();
  for (const s of done) {
    const e1rm = estimateOneRepMax(s.weightKg, s.reps);
    const w = s.weightKg ?? 0;
    const vol = w * (s.reps ?? 0);
    if (e1rm > 0 && (!records.bestE1rm || e1rm > records.bestE1rm.value)) records.bestE1rm = { value: e1rm, set: s };
    if (w > 0 && (!records.heaviest || w > records.heaviest.value)) records.heaviest = { value: w, set: s };
    if (vol > 0 && (!records.bestSetVolume || vol > records.bestSetVolume.value)) records.bestSetVolume = { value: vol, set: s };
    if (!records.mostReps || (s.reps ?? 0) > records.mostReps.value) records.mostReps = { value: s.reps ?? 0, set: s };
    const prev = sessionVolume.get(s.sessionId);
    sessionVolume.set(s.sessionId, { value: (prev?.value ?? 0) + vol, date: s.date });
  }
  for (const [sessionId, { value, date }] of sessionVolume) {
    if (value > 0 && (!records.bestSessionVolume || value > records.bestSessionVolume.value)) {
      records.bestSessionVolume = { value, date, sessionId };
    }
  }
  return records;
}

/**
 * ¿Qué récords bate `set` frente a todas las series anteriores de ese
 * ejercicio? Se compara solo contra series completadas ANTES (por fecha y
 * hora de completado), así que repetir la marca no cuenta como récord.
 */
export function detectRecords(set: WorkoutSet, history: WorkoutSet[]): RecordKind[] {
  if (!isCountable(set)) return [];
  const setTime = set.completedAt ?? set.updatedAt;
  const prior = history.filter(
    (s) =>
      s.id !== set.id &&
      isCountable(s) &&
      (s.date < set.date || (s.date === set.date && (s.completedAt ?? s.updatedAt) < setTime))
  );
  if (prior.length === 0) return [];

  const kinds: RecordKind[] = [];
  const w = set.weightKg ?? 0;
  const reps = set.reps ?? 0;
  const e1rm = estimateOneRepMax(set.weightKg, set.reps);
  const maxPrior = (fn: (s: WorkoutSet) => number) => Math.max(0, ...prior.map(fn));

  if (e1rm > 0 && e1rm > maxPrior((s) => estimateOneRepMax(s.weightKg, s.reps))) kinds.push('e1rm');
  if (w > 0 && w > maxPrior((s) => s.weightKg ?? 0)) kinds.push('weight');
  const sameWeight = prior.filter((s) => (s.weightKg ?? 0) === w);
  if (sameWeight.length > 0 && reps > Math.max(...sameWeight.map((s) => s.reps ?? 0))) kinds.push('reps');
  if (w > 0 && w * reps > maxPrior((s) => (s.weightKg ?? 0) * (s.reps ?? 0))) kinds.push('volume');
  return kinds;
}

export interface ExerciseSessionPoint {
  sessionId: string;
  date: string;
  bestE1rm: number;
  topWeight: number;
  volume: number;
  totalReps: number;
  sets: WorkoutSet[];
}

/** Un punto por sesión (ordenado por fecha) para las gráficas. */
export function buildExerciseTimeline(sets: WorkoutSet[]): ExerciseSessionPoint[] {
  const bySession = new Map<string, WorkoutSet[]>();
  for (const s of sets.filter(isCountable)) {
    const list = bySession.get(s.sessionId) ?? [];
    list.push(s);
    bySession.set(s.sessionId, list);
  }
  return [...bySession.entries()]
    .map(([sessionId, list]) => {
      const ordered = list.slice().sort((a, b) => a.setIndex - b.setIndex);
      return {
        sessionId,
        date: ordered[0].date,
        bestE1rm: Math.max(...ordered.map((s) => estimateOneRepMax(s.weightKg, s.reps))),
        topWeight: Math.max(...ordered.map((s) => s.weightKg ?? 0)),
        volume: ordered.reduce((sum, s) => sum + (s.weightKg ?? 0) * (s.reps ?? 0), 0),
        totalReps: ordered.reduce((sum, s) => sum + (s.reps ?? 0), 0),
        sets: ordered,
        _t: Math.min(...ordered.map((s) => s.completedAt ?? s.updatedAt)),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a._t - b._t)
    .map(({ _t, ...point }) => {
      void _t;
      return point;
    });
}
