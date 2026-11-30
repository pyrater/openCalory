"use client";

import { useMemo, useState } from "react";
import { Activity, Dumbbell, Footprints, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { SettingsHeaderLink } from "@/components/shell/settings-header-link";
import { PageStagger, StaggerItem } from "@/components/motion/motion-primitives";
import { useWorkouts } from "@/components/workouts/use-workouts";
import { formatWeight } from "@/components/trends/chart-utils";
import { triggerHaptic } from "@/lib/motion";
import { db } from "@/lib/db/opencalory-db";
import { useLiveQuery } from "dexie-react-hooks";
import type { ManualWorkout, Workout } from "@/lib/workouts/model";

const KG_TO_LB = 2.20462;
function todayIso() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function prettyDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
function weightUnitValue(valueKg: number, unit: "kg" | "lb") {
  return unit === "lb" ? valueKg * KG_TO_LB : valueKg;
}

export default function WorkoutsPage() {
  const { workouts, garminConnected, loading, busy, error, save, remove, importGarmin, setError } = useWorkouts();
  const userGoals = useLiveQuery(() => db.userGoals.get("active"), []);
  const weightUnit = userGoals?.weightUnit === "lb" ? "lb" : "kg";
  const [editing, setEditing] = useState<ManualWorkout | null>(null);
  const [kind, setKind] = useState<"cardio" | "strength">("cardio");
  const [name, setName] = useState("");
  const [date, setDate] = useState(todayIso);
  const [duration, setDuration] = useState("");
  const [calories, setCalories] = useState("");
  const [sets, setSets] = useState("3");
  const [reps, setReps] = useState("10");
  const [weight, setWeight] = useState("");
  const [formError, setFormError] = useState("");
  const [syncMessage, setSyncMessage] = useState("");

  const sorted = useMemo(() => [...workouts].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)), [workouts]);
  const reset = () => {
    setEditing(null); setName(""); setDate(todayIso()); setDuration(""); setCalories("");
    setSets("3"); setReps("10"); setWeight(""); setFormError("");
  };
  const beginEdit = (workout: ManualWorkout) => {
    setEditing(workout); setKind(workout.kind); setName(workout.name); setDate(workout.date);
    setDuration(workout.kind === "cardio" ? String(workout.durationMinutes) : "");
    setCalories(workout.kind === "cardio" && workout.calories !== undefined ? String(workout.calories) : "");
    setSets(workout.kind === "strength" ? String(workout.sets) : "3");
    setReps(workout.kind === "strength" ? String(workout.reps) : "10");
    setWeight(workout.kind === "strength" && workout.weightKg !== undefined ? String(Number(weightUnitValue(workout.weightKg, weightUnit).toFixed(1))) : "");
    setFormError("");
    document.getElementById("workout-entry-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setFormError("");
    const cleanName = name.trim();
    if (!cleanName) return setFormError("Add an exercise or activity name.");
    const id = editing?.id ?? crypto.randomUUID();
    if (kind === "cardio") {
      const minutes = Number(duration);
      const kcal = calories === "" ? undefined : Number(calories);
      if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 10080) return setFormError("Enter a duration greater than 0 minutes.");
      if (kcal !== undefined && (!Number.isFinite(kcal) || kcal < 0)) return setFormError("Calories must be 0 or greater.");
      const item: ManualWorkout = { id, date, name: cleanName, kind, source: "manual", durationMinutes: minutes, ...(kcal === undefined ? {} : { calories: kcal }) };
      save(item);
    } else {
      const setCount = Number(sets); const repCount = Number(reps); const enteredWeight = weight === "" ? undefined : Number(weight);
      if (!Number.isInteger(setCount) || setCount < 1 || !Number.isInteger(repCount) || repCount < 1) return setFormError("Sets and reps must be positive whole numbers.");
      if (enteredWeight !== undefined && (!Number.isFinite(enteredWeight) || enteredWeight < 0)) return setFormError("Weight must be 0 or greater.");
      const item: ManualWorkout = { id, date, name: cleanName, kind, source: "manual", sets: setCount, reps: repCount, ...(enteredWeight === undefined ? {} : { weightKg: weightUnit === "lb" ? enteredWeight / KG_TO_LB : enteredWeight }) };
      save(item);
    }
    triggerHaptic(8); reset();
  };
  const display = (item: Workout) => {
    if (item.source === "manual" && item.kind === "strength") return [`${item.sets} sets × ${item.reps} reps`, item.weightKg !== undefined ? formatWeight(item.weightKg, weightUnit) : null].filter(Boolean).join(" · ");
    return [item.durationMinutes !== undefined ? `${Number(item.durationMinutes.toFixed(1))} min` : null, item.source === "garmin" && item.distanceKm ? `${item.distanceKm.toFixed(2)} km` : null, item.calories !== undefined ? `${Math.round(item.calories)} kcal recorded` : null].filter(Boolean).join(" · ");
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
            <button type="button" onClick={() => void syncGarmin()} disabled={busy || loading} className="touch-target tactile-press inline-flex items-center gap-2 px-4 min-h-[42px] rounded-full liquid-pill-glass text-xs font-semibold disabled:opacity-50">
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />{busy ? "Syncing…" : garminConnected ? "Sync Garmin" : "Import Garmin"}
            </button>
            <SettingsHeaderLink />
          </header>
        </StaggerItem>
        {(error || formError || syncMessage) && <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">{formError || error || syncMessage}{error && <button type="button" onClick={() => setError("")} className="ml-2 underline">Dismiss</button>}</p>}
        <StaggerItem>
          <section id="workout-entry-form" className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-4" aria-labelledby="workout-form-heading">
            <div className="flex items-center gap-2.5"><span className="w-9 h-9 rounded-xl bg-[var(--macro-calories)]/15 text-[var(--macro-calories)] grid place-items-center"><Plus className="w-4 h-4" aria-hidden="true" /></span><div><h2 id="workout-form-heading" className="text-base font-bold">{editing ? "Edit workout" : "Log a workout"}</h2><p className="text-[11px] text-muted-foreground">Manual entries save on this device and sync when available.</p></div></div>
            <form onSubmit={submit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Workout type">
                {(["cardio", "strength"] as const).map((choice) => <button key={choice} type="button" onClick={() => setKind(choice)} aria-pressed={kind === choice} className={`touch-target rounded-xl border px-3 py-2.5 text-xs font-semibold capitalize flex items-center justify-center gap-2 ${kind === choice ? "border-foreground/40 bg-foreground/10 text-foreground" : "border-border text-muted-foreground"}`}>{choice === "cardio" ? <Footprints className="w-4 h-4" aria-hidden="true" /> : <Dumbbell className="w-4 h-4" aria-hidden="true" />}{choice}</button>)}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs font-medium space-y-1.5"><span>Activity / exercise</span><input required maxLength={120} value={name} onChange={e => setName(e.target.value)} placeholder={kind === "cardio" ? "Running, cycling…" : "Squat, bench press…"} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" /></label>
                <label className="text-xs font-medium space-y-1.5"><span>Date</span><input required type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" /></label>
                {kind === "cardio" ? <>
                  <label className="text-xs font-medium space-y-1.5"><span>Duration (minutes)</span><input required type="number" min="1" max="10080" step="1" inputMode="numeric" value={duration} onChange={e => setDuration(e.target.value)} placeholder="30" className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" /></label>
                  <label className="text-xs font-medium space-y-1.5"><span>Calories recorded <span className="text-muted-foreground font-normal">(optional)</span></span><input type="number" min="0" step="1" inputMode="numeric" value={calories} onChange={e => setCalories(e.target.value)} placeholder="From your device or estimate" className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" /><span className="block text-[10px] text-muted-foreground">Recorded only; this does not change your calorie goal.</span></label>
                </> : <>
                  <label className="text-xs font-medium space-y-1.5"><span>Sets</span><input required type="number" min="1" max="999" step="1" inputMode="numeric" value={sets} onChange={e => setSets(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" /></label>
                  <label className="text-xs font-medium space-y-1.5"><span>Reps per set</span><input required type="number" min="1" max="9999" step="1" inputMode="numeric" value={reps} onChange={e => setReps(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" /></label>
                  <label className="text-xs font-medium space-y-1.5"><span>Weight ({weightUnit}) <span className="text-muted-foreground font-normal">(optional)</span></span><input type="number" min="0" step="0.1" inputMode="decimal" value={weight} onChange={e => setWeight(e.target.value)} placeholder={`e.g. 40 ${weightUnit}`} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" /></label>
                </>}
              </div>
              <div className="flex flex-wrap gap-2"><button type="submit" className="touch-target px-4 min-h-[40px] rounded-full bg-foreground text-background text-xs font-semibold">{editing ? "Save changes" : "Add workout"}</button>{editing && <button type="button" onClick={reset} className="touch-target px-4 min-h-[40px] rounded-full liquid-pill-glass text-xs font-semibold">Cancel</button>}</div>
            </form>
          </section>
        </StaggerItem>
        <StaggerItem>
          <section className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3" aria-labelledby="workout-history-heading">
            <div className="flex items-center justify-between gap-2"><div><h2 id="workout-history-heading" className="text-base font-bold">Activity history</h2><p className="text-[11px] text-muted-foreground">Calories shown here are recorded values, not goal adjustments.</p></div><span className="text-[11px] text-muted-foreground tabular-nums">{workouts.length} {workouts.length === 1 ? "workout" : "workouts"}</span></div>
            {loading && sorted.length === 0 ? <p className="py-8 text-center text-xs text-muted-foreground">Loading saved workouts…</p> : sorted.length === 0 ? <div className="py-8 text-center"><Activity className="w-6 h-6 mx-auto text-muted-foreground mb-2" aria-hidden="true" /><p className="text-sm font-semibold">No workouts yet</p><p className="text-xs text-muted-foreground mt-1">Add an activity above or import from Garmin.</p></div> : <ul className="divide-y divide-border/70">{sorted.map(item => <li key={item.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-1"><span className="w-9 h-9 rounded-xl bg-surface-sub grid place-items-center text-muted-foreground shrink-0">{item.kind === "cardio" ? <Footprints className="w-4 h-4" aria-hidden="true" /> : <Dumbbell className="w-4 h-4" aria-hidden="true" />}</span><div className="min-w-0 flex-1"><div className="flex items-center gap-2 min-w-0"><span className="text-sm font-semibold truncate">{item.name}</span><span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-[9px] uppercase tracking-wide text-muted-foreground">{item.source === "garmin" ? "Garmin" : "Manual"}</span></div><p className="text-[11px] text-muted-foreground mt-0.5">{prettyDate(item.date)}{display(item) ? ` · ${display(item)}` : ""}</p></div>{item.source === "manual" && <div className="flex items-center"><button type="button" onClick={() => beginEdit(item)} aria-label={`Edit ${item.name}`} className="touch-target w-9 h-9 rounded-full grid place-items-center text-muted-foreground hover:text-foreground"><Pencil className="w-3.5 h-3.5" aria-hidden="true" /></button><button type="button" onClick={() => remove(item.id)} aria-label={`Delete ${item.name}`} className="touch-target w-9 h-9 rounded-full grid place-items-center text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button></div>}</li>)}</ul>}
          </section>
        </StaggerItem>
      </PageStagger>
    </AppShell>
  );
}
