"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Activity, Dumbbell, Footprints, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { SettingsHeaderLink } from "@/components/shell/settings-header-link";
import { PageStagger, StaggerItem } from "@/components/motion/motion-primitives";
import { useWorkouts } from "@/components/workouts/use-workouts";
import { formatWeight } from "@/components/trends/chart-utils";
import { triggerHaptic } from "@/lib/motion";
import { db } from "@/lib/db/opencalory-db";
import { useLiveQuery } from "dexie-react-hooks";
import { manualWorkoutSchema, type ManualWorkout, type Workout } from "@/lib/workouts/model";
import { estimateWorkoutCalories, filterActivities, findActivity, isWorkoutBodyWeight, MAX_WORKOUT_MINUTES } from "@/lib/workouts/activity-catalog";

const KG_TO_LB = 2.20462;
const SAVED_ACTIVITY = "__saved_activity__";
const fieldClass = "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2.5 text-sm";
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
  const [activityQuery, setActivityQuery] = useState("");
  const [date, setDate] = useState(todayIso);
  const [duration, setDuration] = useState("");
  const [bodyWeight, setBodyWeight] = useState<string | null>(null);
  const [sets, setSets] = useState("3");
  const [reps, setReps] = useState("10");
  const [weight, setWeight] = useState("");
  const [formError, setFormError] = useState("");
  const [syncMessage, setSyncMessage] = useState("");

  const weighIn = useLiveQuery(async () => {
    if (!date) return undefined;
    const latest = await db.weightLogs.where("date").belowOrEqual(date).reverse()
      .filter(entry => isWorkoutBodyWeight(entry.weightKg)).first();
    if (!latest) return undefined;
    const sameDay = await db.weightLogs.where("date").equals(latest.date).toArray();
    const weightKg = sameDay.filter(entry => isWorkoutBodyWeight(entry.weightKg))
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt) || b.updatedAt - a.updatedAt)[0]?.weightKg;
    return { date, weightKg };
  }, [date]);
  const preset = findActivity(kind, name);
  const activityGroups = useMemo(() => filterActivities(kind, activityQuery), [kind, activityQuery]);
  const activityCount = activityGroups.reduce((total, group) => total + group.activities.length, 0);
  const selectedOutsideFilter = preset && !activityGroups.some(group => group.activities.includes(preset));
  const savedActivity = name === SAVED_ACTIVITY && editing?.kind === kind ? editing : null;
  const availableWeight = editing?.estimateWeightKg ?? (weighIn?.date === date ? weighIn.weightKg : undefined) ?? userGoals?.profile?.weightKg;
  const estimateWeightKg = bodyWeight === null ? availableWeight : Number(bodyWeight) / (weightUnit === "lb" ? KG_TO_LB : 1);
  const minutes = duration === "" ? undefined : Number(duration);
  const estimate = estimateWorkoutCalories(preset?.met, minutes ?? 0, estimateWeightKg);
  const sorted = useMemo(() => [...workouts].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)), [workouts]);
  const reset = () => {
    setEditing(null); setName(""); setActivityQuery(""); setDate(todayIso()); setDuration(""); setBodyWeight(null);
    setSets("3"); setReps("10"); setWeight(""); setFormError("");
  };
  const beginEdit = (workout: ManualWorkout) => {
    setActivityQuery("");
    const canSelectPreset = findActivity(workout.kind, workout.name) && (workout.calories === undefined || workout.estimateWeightKg !== undefined);
    setEditing(workout); setKind(workout.kind); setName(canSelectPreset ? workout.name : SAVED_ACTIVITY); setDate(workout.date);
    setDuration(workout.durationMinutes === undefined ? "" : String(workout.durationMinutes));
    setBodyWeight(null);
    setSets(workout.kind === "strength" ? String(workout.sets) : "3");
    setReps(workout.kind === "strength" ? String(workout.reps) : "10");
    setWeight(workout.kind === "strength" && workout.weightKg !== undefined ? String(Number(weightUnitValue(workout.weightKg, weightUnit).toFixed(1))) : "");
    setFormError("");
    document.getElementById("workout-entry-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setFormError("");
    const activityName = preset?.name ?? savedActivity?.name;
    if (!activityName) return setFormError("Choose an activity or exercise.");
    const keepSavedCalories = savedActivity && minutes === savedActivity.durationMinutes;
    const calories = keepSavedCalories ? savedActivity.calories : estimate;
    const base = { id: editing?.id ?? crypto.randomUUID(), date, name: activityName, kind, source: "manual",
      durationMinutes: minutes, calories,
      estimateWeightKg: keepSavedCalories ? savedActivity.estimateWeightKg : estimate !== undefined ? estimateWeightKg : undefined };
    const parsed = manualWorkoutSchema.safeParse(kind === "cardio" ? base : {
      ...base, sets: Number(sets), reps: Number(reps),
      weightKg: weight === "" ? undefined : weightUnit === "lb" ? Number(weight) / KG_TO_LB : Number(weight),
    });
    if (!parsed.success) return setFormError("Check the date, duration, and workout details before saving.");
    save(parsed.data);
    triggerHaptic(8); reset();
  };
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
        {(error || formError || syncMessage) && <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">{formError || error || syncMessage}{error && <button type="button" onClick={() => setError("")} className="ml-2 underline">Dismiss</button>}</p>}
        <StaggerItem>
          <section id="workout-entry-form" className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-4" aria-labelledby="workout-form-heading">
            <div className="flex items-center gap-2.5"><span className="w-9 h-9 rounded-xl bg-[var(--macro-calories)]/15 text-[var(--macro-calories)] grid place-items-center"><Plus className="w-4 h-4" aria-hidden="true" /></span><div><h2 id="workout-form-heading" className="text-base font-bold">{editing ? "Edit workout" : "Log a workout"}</h2><p className="text-[11px] text-muted-foreground">Manual entries save on this device and sync when available.</p></div></div>
            <form onSubmit={submit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Workout type">
                {(["cardio", "strength"] as const).map((choice) => <button key={choice} type="button" onClick={() => { if (choice !== kind) { setKind(choice); setName(""); setActivityQuery(""); setFormError(""); } }} aria-pressed={kind === choice} className={`touch-target rounded-xl border px-3 py-2.5 text-xs font-semibold capitalize flex items-center justify-center gap-2 ${kind === choice ? "border-foreground/40 bg-foreground/10 text-foreground" : "border-border text-muted-foreground"}`}>{choice === "cardio" ? <Footprints className="w-4 h-4" aria-hidden="true" /> : <Dumbbell className="w-4 h-4" aria-hidden="true" />}{choice}</button>)}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0 text-xs font-medium space-y-1.5 sm:col-span-2">
                  <label htmlFor="exercise-search">Find an exercise</label>
                  <input id="exercise-search" type="search" value={activityQuery} onChange={e => setActivityQuery(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.preventDefault(); }}
                    placeholder={kind === "cardio" ? "Filter by activity or pace (e.g. run 9 mph)" : "Filter by exercise (e.g. bench press)"}
                    className={fieldClass} aria-describedby="exercise-search-feedback" />
                  <span id="exercise-search-feedback" aria-live="polite" className="block text-[11px] font-normal text-muted-foreground">
                    {activityCount === 0 ? "No matching exercises." : `${activityCount} ${activityCount === 1 ? "exercise" : "exercises"} available. Choose one below.`}
                  </span>
                </div>
                <label className="min-w-0 text-xs font-medium space-y-1.5"><span>Activity / exercise</span>
                  <select required value={name} onChange={e => setName(e.target.value)} className={fieldClass}>
                    <option value="" disabled>Choose {kind === "cardio" ? "an activity" : "an exercise"}</option>
                    {editing?.kind === kind && <option value={SAVED_ACTIVITY}>{editing.name} (saved entry)</option>}
                    {selectedOutsideFilter && <option value={preset.name}>{preset.name}</option>}
                    {activityGroups.map(group => <optgroup key={group.label} label={group.label}>
                      {group.activities.map(activity => <option key={activity.name} value={activity.name}>{activity.name}</option>)}
                    </optgroup>)}
                  </select>
                </label>
                <label className="text-xs font-medium space-y-1.5"><span>Date</span><input required type="date" value={date} onChange={e => setDate(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" /></label>
                {kind === "strength" && <>
                  <label className="text-xs font-medium space-y-1.5"><span>Sets</span><input required type="number" min="1" max="999" step="1" inputMode="numeric" value={sets} onChange={e => setSets(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" /></label>
                  <label className="text-xs font-medium space-y-1.5"><span>Reps per set</span><input required type="number" min="1" max="9999" step="1" inputMode="numeric" value={reps} onChange={e => setReps(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" /></label>
                  <label className="text-xs font-medium space-y-1.5"><span>Weight lifted ({weightUnit}) <span className="text-muted-foreground font-normal">(optional)</span></span><input type="number" min="0" step="0.1" inputMode="decimal" value={weight} onChange={e => setWeight(e.target.value)} placeholder={`e.g. 40 ${weightUnit}`} className={fieldClass} /></label>
                </>}
                <label className="text-xs font-medium space-y-1.5"><span>Duration (minutes){kind === "strength" && <span className="text-muted-foreground font-normal"> (optional)</span>}</span><input required={kind === "cardio"} type="number" min="0.1" max={MAX_WORKOUT_MINUTES} step="any" inputMode="decimal" value={duration} onChange={e => setDuration(e.target.value)} placeholder="30" className={fieldClass} /></label>
                {!savedActivity && <label className="text-xs font-medium space-y-1.5"><span>Body weight ({weightUnit})</span><input type="number" min="0.1" max={weightUnitValue(1000, weightUnit)} step="any" inputMode="decimal" value={bodyWeight ?? (isWorkoutBodyWeight(availableWeight) ? Number(weightUnitValue(availableWeight, weightUnit).toFixed(2)) : "")} onChange={e => setBodyWeight(e.target.value)} placeholder="For the calorie estimate" className={fieldClass} /></label>}
              </div>
              <div className="rounded-xl border border-border bg-surface-sub px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
                  <span>{savedActivity ? "Saved calories" : "Estimated calories burned"}</span>
                  <output aria-live="polite" className="text-sm font-bold tabular-nums">
                    {savedActivity ? (minutes === savedActivity.durationMinutes && savedActivity.calories !== undefined ? `${savedActivity.calories} kcal` : "—") : estimate === undefined ? "—" : `${estimate.toLocaleString()} kcal`}
                  </output>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {savedActivity ? "Choose a catalog activity to recalculate." : !preset ? "Choose an activity to get an estimate." : !minutes ? "Enter the workout duration to get an estimate." : !isWorkoutBodyWeight(estimateWeightKg) ? "Enter your body weight to estimate calories, or save without an estimate." : kind === "strength" ? "Based on body weight, duration, and typical effort for this exercise—not the weight lifted." : "Based on activity intensity, duration, and body weight. This does not change your calorie goal."}
                </p>
                {!savedActivity && <p className="mt-1 text-[11px] text-muted-foreground">Source: <a href="https://pacompendium.com/adult-compendium/" target="_blank" rel="noreferrer" className="underline underline-offset-2">2024 Adult Compendium</a>. Actual burn varies.</p>}
              </div>
              <div className="flex flex-wrap gap-2"><button type="submit" className="touch-target px-4 min-h-[40px] rounded-full bg-foreground text-background text-xs font-semibold">{editing ? "Save changes" : "Add workout"}</button>{editing && <button type="button" onClick={reset} className="touch-target px-4 min-h-[40px] rounded-full liquid-pill-glass text-xs font-semibold">Cancel</button>}</div>
            </form>
          </section>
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
