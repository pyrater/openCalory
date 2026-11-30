"use client";

import { useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Activity, Dumbbell, Footprints, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { formatWeight } from "@/components/trends/chart-utils";
import { db } from "@/lib/db/opencalory-db";
import type { ManualWorkout, Workout } from "@/lib/workouts/model";
import { useWorkouts } from "./use-workouts";
import { WorkoutForm } from "./workout-form";

interface WorkoutActivityLogProps {
  showHistory: boolean;
  onSaved?: () => void;
  children?: ReactNode;
}

function prettyDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function workoutDetails(item: Workout, weightUnit: "lb" | "kg") {
  const strength = item.source === "manual" && item.kind === "strength" ? item : null;
  const estimated = item.source === "manual" && item.estimateWeightKg !== undefined && item.caloriesOverride === undefined;
  return [
    strength && `${strength.sets} sets × ${strength.reps} reps`,
    strength?.weightKg !== undefined && formatWeight(strength.weightKg, weightUnit),
    item.durationMinutes !== undefined && `${Number(item.durationMinutes.toFixed(1))} min`,
    item.distanceKm ? `${item.distanceKm.toFixed(2)} km` : null,
    item.calories !== undefined && `${Math.round(item.calories)} kcal ${estimated ? "estimated" : "recorded"}`,
  ].filter(Boolean).join(" · ");
}

export function WorkoutActivityLog({ showHistory, onSaved, children }: WorkoutActivityLogProps) {
  const { workouts, garminConnected, loading, busy, error, save, remove, importGarmin, setError } = useWorkouts();
  const goals = useLiveQuery(() => db.userGoals.get("active"), []);
  const weightUnit = goals?.weightUnit === "lb" ? "lb" : "kg";
  const [editor, setEditor] = useState<ManualWorkout | "new" | null>(null);
  const [syncMessage, setSyncMessage] = useState("");
  const sorted = [...workouts].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));

  const syncGarmin = async () => {
    setSyncMessage("");
    const imported = await importGarmin();
    if (imported != null) setSyncMessage(imported === 0 ? "No new Garmin workouts." : `Imported ${imported} Garmin ${imported === 1 ? "workout" : "workouts"}.`);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setEditor("new")} className="touch-target inline-flex items-center gap-2 px-4 min-h-[44px] rounded-full liquid-pill-primary text-xs font-semibold">
          <Plus className="w-4 h-4" aria-hidden="true" /> Log a workout
        </button>
        <button type="button" onClick={() => void syncGarmin()} disabled={busy || loading} className="touch-target inline-flex items-center gap-2 px-4 min-h-[44px] rounded-full liquid-pill-glass text-xs font-semibold disabled:opacity-50">
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />{busy ? "Syncing…" : garminConnected ? "Sync Garmin" : "Import Garmin"}
        </button>
      </div>
      {(error || syncMessage) && (
        <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
          {error || syncMessage}{error && <button type="button" onClick={() => setError("")} className="ml-2 underline">Dismiss</button>}
        </p>
      )}
      {children}
      {showHistory && (
        <section className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3" aria-labelledby="workout-history-heading">
          <div className="flex items-center justify-between gap-2">
            <div><h2 id="workout-history-heading" className="text-base font-bold">Activity history</h2><p className="text-[11px] text-muted-foreground">Standalone workouts and Garmin activities. Workout calories do not change your daily calorie goal.</p></div>
            <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">{sorted.length} {sorted.length === 1 ? "workout" : "workouts"}</span>
          </div>
          {sorted.length > 0 ? (
            <ul className="divide-y divide-border/70">
              {sorted.map(item => {
                const details = workoutDetails(item, weightUnit);
                return (
                  <li key={item.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-1">
                    <span className="w-9 h-9 rounded-xl bg-surface-sub grid place-items-center text-muted-foreground shrink-0">
                      {item.kind === "cardio" ? <Footprints className="w-4 h-4" aria-hidden="true" /> : <Dumbbell className="w-4 h-4" aria-hidden="true" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-semibold break-words min-w-0">{item.name}</span>
                        <span className="rounded-full border border-border px-2 py-0.5 text-[9px] uppercase tracking-wide text-muted-foreground">{item.source === "garmin" ? "Garmin" : "Manual"}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">{prettyDate(item.date)}{details && ` · ${details}`}</p>
                    </div>
                    {item.source === "manual" && <div className="flex items-center">
                      <button type="button" onClick={() => setEditor(item)} aria-label={`Edit ${item.name}`} className="touch-target w-9 h-9 rounded-full grid place-items-center text-muted-foreground hover:text-foreground"><Pencil className="w-3.5 h-3.5" aria-hidden="true" /></button>
                      <button type="button" onClick={() => remove(item.id)} aria-label={`Delete ${item.name}`} className="touch-target w-9 h-9 rounded-full grid place-items-center text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                    </div>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="py-6 text-center text-xs text-muted-foreground">
              {loading ? "Loading saved workouts…" : <><Activity className="w-6 h-6 mx-auto mb-2" aria-hidden="true" />No standalone workouts or Garmin activities yet.</>}
            </div>
          )}
        </section>
      )}
      <BottomSheet open={editor !== null} onClose={() => setEditor(null)} title={editor === "new" ? "Log workout" : "Edit workout"}>
        {editor && <WorkoutForm
          key={editor === "new" ? "new-workout" : editor.id}
          editing={editor === "new" ? null : editor}
          onCancel={() => setEditor(null)}
          onSave={async entry => { await save(entry); setEditor(null); onSaved?.(); }}
        />}
      </BottomSheet>
    </>
  );
}
