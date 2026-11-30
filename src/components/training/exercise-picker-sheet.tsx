"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Dumbbell, Plus, Search } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { trainingDb as db } from "@/lib/training/training-db";
import {
  MUSCLE_FILTERS,
  displayExerciseName,
  loadExerciseCatalog,
  searchExercises,
  translateMuscle,
  type ExerciseCatalog,
} from "@/lib/training/catalog";
import { createCustomExercise } from "@/lib/training/repo";
import { triggerHaptic } from "@/lib/motion";
import type { ExerciseDefinition } from "@/types/training";

export interface PickedExercise {
  exerciseId: string;
  exerciseName: string;
}

export interface ExercisePickerSheetProps {
  open: boolean;
  onClose: () => void;
  onPick: (exercise: PickedExercise) => void;
  title?: string;
}

export function ExercisePickerSheet({
  open,
  onClose,
  onPick,
  title = "Add exercise",
}: ExercisePickerSheetProps) {
  const [catalog, setCatalog] = useState<ExerciseCatalog | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customMuscle, setCustomMuscle] = useState("chest");

  const customExercises = useLiveQuery(() => db.customExercises.toArray(), []);

  useEffect(() => {
    if (!open || catalog) return;
    let cancelled = false;
    loadExerciseCatalog()
      .then((c) => {
        if (!cancelled) setCatalog(c);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [open, catalog]);

  const all = useMemo<ExerciseDefinition[]>(
    () => [...(customExercises ?? []), ...(catalog?.exercises ?? [])],
    [customExercises, catalog]
  );

  const results = useMemo(
    () => searchExercises(all, query, { muscleFilter: muscle, limit: 80 }),
    [all, query, muscle]
  );

  const pick = (ex: ExerciseDefinition) => {
    triggerHaptic(8);
    onPick({ exerciseId: ex.id, exerciseName: displayExerciseName(ex) });
    setQuery("");
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = customName.trim();
    if (!name) return;
    const created = await createCustomExercise({ name, primaryMuscles: [customMuscle] });
    setCreating(false);
    setCustomName("");
    pick(created);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle={catalog ? `${catalog.exercises.length} exercises in the local catalog` : "Loading catalog…"}
      icon={<Dumbbell className="w-4 h-4" aria-hidden="true" />}
      dataTestId="exercise-picker"
      size="lg"
    >
      <div className="space-y-3">
        <label className="liquid-input-well rounded-full h-11 px-3.5 flex items-center gap-2">
          <Search className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search: bench press, squat, curl…"
            aria-label="Search exercises"
            className="flex-1 min-w-0 bg-transparent outline-none text-base sm:text-sm text-foreground placeholder:text-muted-foreground"
            autoComplete="off"
          />
        </label>

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1 pb-1" role="group" aria-label="Filter by muscle">
          <button
            type="button"
            onClick={() => setMuscle(null)}
            aria-pressed={muscle === null}
            className={`shrink-0 px-3 h-8 rounded-full text-xs font-medium ${
              muscle === null ? "bg-foreground text-background" : "liquid-pill-glass text-muted-foreground"
            }`}
          >
            Todos
          </button>
          {MUSCLE_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setMuscle(muscle === f.id ? null : f.id)}
              aria-pressed={muscle === f.id}
              className={`shrink-0 px-3 h-8 rounded-full text-xs font-medium ${
                muscle === f.id ? "bg-foreground text-background" : "liquid-pill-glass text-muted-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {creating ? (
          <form onSubmit={handleCreate} className="bg-surface-sub border border-border rounded-2xl p-3 space-y-2.5">
            <p className="text-xs font-semibold text-foreground">New custom exercise</p>
            <input
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Name (e.g. Hammer machine row)"
              aria-label="Exercise name"
              className="w-full h-10 px-3 rounded-xl bg-background border border-border text-base sm:text-sm"
              autoFocus
            />
            <select
              value={customMuscle}
              onChange={(e) => setCustomMuscle(e.target.value)}
              aria-label="Primary muscle"
              className="w-full h-10 px-3 rounded-xl bg-background border border-border text-base sm:text-sm"
            >
              {["chest", "lats", "middle back", "shoulders", "biceps", "triceps", "quads", "hamstrings", "glutes", "calves", "abs"].map((m) => (
                <option key={m} value={m}>
                  {translateMuscle(m, catalog)}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <button type="submit" className="flex-1 h-10 rounded-full liquid-pill-primary text-xs font-semibold">
                Create and add
              </button>
              <button type="button" onClick={() => setCreating(false)} className="h-10 px-4 rounded-full liquid-pill-glass text-xs font-semibold">
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setCreating(true);
              setCustomName(query);
            }}
            className="w-full h-10 rounded-full liquid-pill-glass text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Create custom exercise
          </button>
        )}

        {loadError && (
          <p className="text-xs text-muted-foreground">
            Could not load the catalog ({loadError}). You can still create custom exercises.
          </p>
        )}

        <ul className="divide-y divide-border/60" aria-label="Results">
          {results.map((ex) => (
            <li key={ex.id}>
              <button
                type="button"
                onClick={() => pick(ex)}
                className="w-full text-left py-2.5 px-1 flex items-center justify-between gap-3 tactile-press"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-foreground truncate">
                    {displayExerciseName(ex)}
                  </span>
                  <span className="block text-[11px] text-muted-foreground truncate">
                    {ex.nameEs && ex.nameEs !== ex.name ? `${ex.name} · ` : ""}
                    {ex.primaryMuscles.map((m) => translateMuscle(m, catalog)).join(", ") || "—"}
                    {"custom" in ex ? " · Personalizado" : ""}
                  </span>
                </span>
                <Plus className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
              </button>
            </li>
          ))}
          {catalog && results.length === 0 && (
            <li className="py-6 text-center text-sm text-muted-foreground">Sin resultados. Prueba otra palabra o crea uno.</li>
          )}
        </ul>
      </div>
    </BottomSheet>
  );
}
