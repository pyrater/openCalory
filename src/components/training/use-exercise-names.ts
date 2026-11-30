import { useEffect, useState } from 'react';
import { loadExerciseCatalog, type ExerciseCatalog } from '@/lib/training/catalog';

/** Resolve legacy built-in exercise snapshots by ID without rewriting workout history. */
export function useExerciseNames(enabled = true) {
  const [catalog, setCatalog] = useState<ExerciseCatalog | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadExerciseCatalog().then((result) => {
      if (!cancelled) setCatalog(result);
    }).catch(() => { /* Keep the saved name if the catalog is unavailable. */ });
    return () => { cancelled = true; };
  }, [enabled]);
  return ({ exerciseId, exerciseName }: { exerciseId: string; exerciseName: string }) =>
    catalog?.exercises.find((exercise) => exercise.id === exerciseId)?.name ?? exerciseName;
}
