"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity, Dumbbell, Footprints, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { SettingsHeaderLink } from "@/components/shell/settings-header-link";
import { PageStagger, StaggerItem } from "@/components/motion/motion-primitives";
import { useWorkouts } from "@/components/workouts/use-workouts";
import { WorkoutForm } from "@/components/workouts/workout-form";
import { formatWeight } from "@/components/trends/chart-utils";
import { db } from "@/lib/db/opencalory-db";
import { useLiveQuery } from "dexie-react-hooks";
import type { ManualWorkout, Workout } from "@/lib/workouts/model";


function prettyDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
export default function WorkoutsPage() {
  const { workouts, garminConnected, loading, busy, error, save, remove, importGarmin, setError } = useWorkouts();
  const userGoals = useLiveQuery(() => db.userGoals.get("active"), []);
  const weightUnit = userGoals?.weightUnit === "lb" ? "lb" : "kg";
  const [editing, setEditing] = useState<ManualWorkout | null>(null);
  const [syncMessage, setSyncMessage] = useState("");
  const sorted = [...workouts].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
  const beginEdit = (workout: ManualWorkout) => {
    setEditing(workout);
    document.getElementById("workout-entry-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const saveForm = async (entry: ManualWorkout) => { await save(entry); setEditing(null); };
  const display = (item: Workout) => {
    const strength = item.source === "manual" && item.kind === "strength" ? item : null;
    return [strength && `${strength.sets} sets × ${strength.reps} reps`,
      strength?.weightKg !== undefined && formatWeight(strength.weightKg, weightUnit),
      item.durationMinutes !== undefined && `${Number(item.durationMinutes.toFixed(1))} min`,
      item.source === "garmin" && item.distanceKm && `${item.distanceKm.toFixed(2)} km`,
      item.calories !== undefined && `${Math.round(item.calories)} kcal ${item.source === "manual" && item.estimateWeightKg !== undefined ? "estimated" : "recorded"}`,
    ].filter(Boolean).join(" · ");
  };

  const syncGarmin = async () => {
    setSyncMessage("");
    const imported = await importGarmin();
    if (imported != null) setSyncMessage(imported === 0 ? "No new Garmin workouts." : `Imported ${imported} Garmin ${imported === 1 ? "workout" : "workouts"}.`);
  };

  return (
    <AppShell>
      <PageStagger className="flex flex-col gap-5 sm:gap-6 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-28 lg:pb-8 max-w-5xl mx-auto w-full">
        <StaggerItem>
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div><h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Workouts</h1><p className="text-xs sm:text-sm text-muted-foreground mt-0.5">Cardio, strength, and Garmin activities</p></div>
            <Link href="/workouts/training" className="touch-target inline-flex items-center gap-2 px-4 min-h-[42px] rounded-full liquid-pill-glass text-xs font-semibold"><Dumbbell className="w-3.5 h-3.5" aria-hidden="true" />Strength training</Link>
            <button type="button" onClick={() => void syncGarmin()} disabled={busy || loading} className="touch-target tactile-press inline-flex items-center gap-2 px-4 min-h-[42px] rounded-full liquid-pill-glass text-xs font-semibold disabled:opacity-50">
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />{busy ? "Syncing…" : garminConnected ? "Sync Garmin" : "Import Garmin"}
            </button>
            <SettingsHeaderLink />
          </header>
        </StaggerItem>
        <StaggerItem>
          {(error || syncMessage) && <p role="status" className="mb-3 rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">{error || syncMessage}{error && <button type="button" onClick={() => setError("")} className="ml-2 underline">Dismiss</button>}</p>}
          <WorkoutForm key={editing?.id ?? "new-workout"} editing={editing} onSave={saveForm} onCancel={() => setEditing(null)} />
        </StaggerItem>
        <StaggerItem>
          <section className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3" aria-labelledby="workout-history-heading">
            <div className="flex items-center justify-between gap-2"><div><h2 id="workout-history-heading" className="text-base font-bold">Activity history</h2><p className="text-[11px] text-muted-foreground">Workout calories do not change your daily calorie goal.</p></div><span className="text-[11px] text-muted-foreground tabular-nums">{workouts.length} {workouts.length === 1 ? "workout" : "workouts"}</span></div>
            {loading && sorted.length === 0 ? <p className="py-8 text-center text-xs text-muted-foreground">Loading saved workouts…</p> : sorted.length === 0 ? <div className="py-8 text-center"><Activity className="w-6 h-6 mx-auto text-muted-foreground mb-2" aria-hidden="true" /><p className="text-sm font-semibold">No workouts yet</p><p className="text-xs text-muted-foreground mt-1">Add an activity above or import from Garmin.</p></div> : <ul className="divide-y divide-border/70">{sorted.map(item => <li key={item.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-1"><span className="w-9 h-9 rounded-xl bg-surface-sub grid place-items-center text-muted-foreground shrink-0">{item.kind === "cardio" ? <Footprints className="w-4 h-4" aria-hidden="true" /> : <Dumbbell className="w-4 h-4" aria-hidden="true" />}</span><div className="min-w-0 flex-1"><div className="flex items-center gap-2 min-w-0"><span className="text-sm font-semibold truncate">{item.name}</span><span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[9px] uppercase tracking-wide text-muted-foreground">{item.source === "garmin" ? "Garmin" : "Manual"}</span></div><p className="text-[11px] text-muted-foreground mt-0.5">{prettyDate(item.date)}{display(item) ? ` · ${display(item)}` : ""}</p></div>{item.source === "manual" && <div className="flex items-center"><button type="button" onClick={() => beginEdit(item)} aria-label={`Edit ${item.name}`} className="touch-target w-9 h-9 rounded-full grid place-items-center text-muted-foreground hover:text-foreground"><Pencil className="w-3.5 h-3.5" aria-hidden="true" /></button><button type="button" onClick={() => remove(item.id)} aria-label={`Delete ${item.name}`} className="touch-target w-9 h-9 rounded-full grid place-items-center text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button></div>}</li>)}</ul>}
          </section>
        </StaggerItem>
      </PageStagger>
    </AppShell>
  );
}
