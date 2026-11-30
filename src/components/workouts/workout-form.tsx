"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Dumbbell, Footprints } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/opencalory-db";
import { getActiveProfile } from "@/lib/auth/profile-client";

import { triggerHaptic } from "@/lib/motion";
import { manualWorkoutSchema, type ManualWorkout } from "@/lib/workouts/model";
import { readWorkoutPresets, saveWorkoutPreset, type WorkoutPreset } from "@/lib/workouts/presets";
import {
  cardioSpeedMph, estimateWorkoutCalories, filterActivities,
  findActivity, inferWorkoutMet, isWorkoutBodyWeight, MAX_WORKOUT_MINUTES,
  resolveWorkoutMet,
} from "@/lib/workouts/activity-catalog";

const KG_TO_LB = 2.20462;
const SAVED_ENTRY = "__saved_entry__";
const CUSTOM_ENTRY = "__custom_entry__";
const fieldClass = "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2.5 text-sm";
type Kind = ManualWorkout["kind"];

export interface WorkoutFormProps {
  editing?: ManualWorkout | null;
  date?: string;
  onSave: (workout: ManualWorkout) => Promise<unknown>;
  onCancel?: () => void;
  submitLabel?: string;
  profileId?: string;
}

function todayIso() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function presetScope(profileId?: string) {
  const profile = getActiveProfile();
  const id = profileId ?? (profile ? (profile.isOwner ? "owner" : profile.id) : "local");
  return `profile-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}-`;
}
export function WorkoutForm({ editing = null, date: initialDate, onSave, onCancel, submitLabel, profileId }: WorkoutFormProps) {
  const goals = useLiveQuery(() => db.userGoals.get("active"), []);
  const weightUnit = goals?.weightUnit === "lb" ? "lb" : "kg";
  const [kind, setKind] = useState<Kind>(editing?.kind ?? "cardio");
  const [name, setName] = useState(editing ? (findActivity(editing.kind, editing.name) ? editing.name : SAVED_ENTRY) : "");
  const [customName, setCustomName] = useState("");
  const [activityQuery, setActivityQuery] = useState("");
  const [date, setDate] = useState(editing?.date ?? initialDate ?? todayIso());
  const [duration, setDuration] = useState(editing?.durationMinutes === undefined ? "" : String(editing.durationMinutes));
  const [distance, setDistance] = useState(editing?.distanceKm === undefined ? "" : String(editing.distanceKm));
  const [bodyWeight, setBodyWeight] = useState("");
  const [sets, setSets] = useState(editing?.kind === "strength" ? String(editing.sets) : "3");
  const [reps, setReps] = useState(editing?.kind === "strength" ? String(editing.reps) : "10");
  const weightKg = editing?.kind === "strength" ? editing.weightKg : undefined;
  const [weightInput, setWeightInput] = useState<string | null>(null);
  const [distanceUnit, setDistanceUnit] = useState<"km" | "mi">("km");
  const [averageWatts, setAverageWatts] = useState(editing?.averageWatts === undefined ? "" : String(editing.averageWatts));
  const [manualSpeed, setManualSpeed] = useState("");
  const [resistance, setResistance] = useState(editing?.resistance === undefined ? "" : String(editing.resistance));
  const [explicitMet, setExplicitMet] = useState(editing?.activityName && editing.met !== undefined ? String(editing.met) : "");
  const [overrideEnabled, setOverrideEnabled] = useState(editing?.caloriesOverride !== undefined);
  const [caloriesOverride, setCaloriesOverride] = useState(editing?.caloriesOverride === undefined ? "" : String(editing.caloriesOverride));
  const [saveAsReusable, setSaveAsReusable] = useState(false);
  const [savedChoices, setSavedChoices] = useState<WorkoutPreset[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const presetIdPrefix = presetScope(profileId);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate saved browser presets after mount
    setSavedChoices(readWorkoutPresets().filter(preset => preset.id.startsWith(presetIdPrefix)));
  }, [presetIdPrefix]);
  const sessionDate = Boolean(initialDate);
  const selectedDate = initialDate ?? date;
  const weighIn = useLiveQuery(async () => {
    if (!selectedDate) return undefined;
    const latest = await db.weightLogs.where("date").belowOrEqual(selectedDate).reverse()
      .filter(entry => Number.isFinite(entry.weightKg) && entry.weightKg > 0 && entry.weightKg <= 1000).first();
    if (!latest) return undefined;
    const sameDay = await db.weightLogs.where("date").equals(latest.date).toArray();
    return sameDay.filter(entry => Number.isFinite(entry.weightKg) && entry.weightKg > 0 && entry.weightKg <= 1000)
      .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt) || b.updatedAt - a.updatedAt)[0]?.weightKg;
  }, [selectedDate]);
  const groups = useMemo(() => filterActivities(kind, activityQuery), [kind, activityQuery]);
  const matches = groups.reduce((count, group) => count + group.activities.length, 0);
  const saved = savedChoices.find(choice => choice.kind === kind && name === `preset:${choice.id}`);
  const isLegacySaved = name === SAVED_ENTRY && editing?.kind === kind ? editing : null;
  const selectedName = name === CUSTOM_ENTRY ? customName.trim() : saved?.name ?? (name === SAVED_ENTRY ? isLegacySaved?.name ?? "" : name);
  const minutes = duration === "" ? undefined : Number(duration);
  const distanceKm = distance === "" ? undefined : Number(distance) * (distanceUnit === "mi" ? 1.609344 : 1);
  const derivedSpeed = distanceKm !== undefined && minutes !== undefined ? cardioSpeedMph(distanceKm, minutes) : undefined;
  const speed = derivedSpeed ?? (manualSpeed !== "" ? Number(manualSpeed) : editing?.speedMph !== undefined && !distance && !averageWatts ? editing.speedMph : undefined);
  const availableWeight = editing?.estimateWeightKg ?? weighIn ?? goals?.profile?.weightKg;
  const estimateWeightKg = bodyWeight === "" ? availableWeight : Number(bodyWeight) / (weightUnit === "lb" ? KG_TO_LB : 1);
  const measuredWeightKg = weightInput === null ? weightKg : weightInput === "" ? undefined : Number(weightInput) / (weightUnit === "lb" ? KG_TO_LB : 1);
  const met = explicitMet === "" ? resolveWorkoutMet(kind, selectedName, speed, averageWatts === "" ? undefined : Number(averageWatts)) : Number(explicitMet);
  const caloriesEstimate = estimateWorkoutCalories(met, minutes ?? 0, estimateWeightKg);
  const guessedMet = overrideEnabled && caloriesOverride !== "" && isWorkoutBodyWeight(estimateWeightKg) ? inferWorkoutMet(Number(caloriesOverride), minutes ?? 0, estimateWeightKg) : undefined;
  const metForSave = explicitMet !== "" ? Number(explicitMet) : guessedMet ?? met;
  const estimate = overrideEnabled ? (caloriesOverride === "" ? undefined : Number(caloriesOverride)) : caloriesEstimate;
  const listChoices = savedChoices.filter(choice => choice.kind === kind);
  const selectedActivity = findActivity(kind, selectedName);
  const selectedOutsideFilter = selectedActivity && !groups.some(group => group.activities.some(activity => activity.name === selectedActivity.name));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!selectedName) { setError("Enter a custom name or choose an activity or exercise."); return; }
    const useRecordedLegacy = Boolean(isLegacySaved && minutes === isLegacySaved.durationMinutes && !overrideEnabled);
    const calories = useRecordedLegacy ? isLegacySaved?.calories : estimate;
    const estimateWeight = useRecordedLegacy ? isLegacySaved?.estimateWeightKg : caloriesEstimate !== undefined || overrideEnabled ? estimateWeightKg : undefined;
    const base = {
      id: editing?.id ?? crypto.randomUUID(), date: selectedDate, name: selectedName, kind, source: "manual" as const,
      durationMinutes: minutes, calories, estimateWeightKg: estimateWeight,
      ...(kind === "cardio" && distanceKm !== undefined ? { distanceKm } : {}),
      ...(kind === "cardio" && speed !== undefined ? { speedMph: speed } : {}),
      ...(averageWatts !== "" ? { averageWatts: Number(averageWatts) } : {}),
      ...(resistance !== "" ? { resistance: Number(resistance) } : {}),
      ...(Number.isFinite(metForSave) && metForSave > 0 ? { met: metForSave } : {}),
      ...(overrideEnabled && calories !== undefined ? { caloriesOverride: calories } : {}),
      ...(name === CUSTOM_ENTRY || saved?.activityName ? { activityName: saved?.activityName ?? selectedName } : editing?.activityName ? { activityName: editing.activityName } : {}),
    };
    const result = manualWorkoutSchema.safeParse(kind === "cardio" ? base : {
      ...base, sets: Number(sets), reps: Number(reps),
      weightKg: measuredWeightKg,
    });
    if (!result.success) { setError("Check the date, duration, and workout details before saving."); return; }
    if (saveAsReusable || name === CUSTOM_ENTRY) {
      try {
        saveWorkoutPreset({ id: `${presetIdPrefix}${kind}-${selectedName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80)}`, name: selectedName, kind,
          activityName: name === CUSTOM_ENTRY ? selectedName : undefined, distanceKm, speedMph: speed,
          averageWatts: averageWatts === "" ? undefined : Number(averageWatts), resistance: resistance === "" ? undefined : Number(resistance),
          durationMinutes: minutes, met: metForSave, caloriesOverride: overrideEnabled && caloriesOverride !== "" ? Number(caloriesOverride) : undefined });
        setSavedChoices(readWorkoutPresets().filter(preset => preset.id.startsWith(presetIdPrefix)));
      } catch { setError("Workout saved, but the reusable preset could not be stored in this browser."); }
    }
    setSaving(true);
    try { await onSave(result.data); triggerHaptic(8); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this workout."); }
    finally { setSaving(false); }
  };

  return <section id="workout-entry-form" className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-4" aria-labelledby="workout-form-heading">
    <div className="flex items-center gap-2.5"><span className="w-9 h-9 rounded-xl bg-[var(--macro-calories)]/15 text-[var(--macro-calories)] grid place-items-center">{kind === "cardio" ? <Footprints className="w-4 h-4" aria-hidden="true" /> : <Dumbbell className="w-4 h-4" aria-hidden="true" />}</span><div><h2 id="workout-form-heading" className="text-base font-bold">{editing ? "Edit workout" : "Log a workout"}</h2><p className="text-[11px] text-muted-foreground">{sessionDate ? "Session date is locked. This entry is saved locally on this device." : "Manual entries save on this device and sync when available."}</p></div></div>
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Workout type">{(["cardio", "strength"] as const).map(choice => <button key={choice} type="button" onClick={() => { if (choice !== kind) { setKind(choice); setName(""); setActivityQuery(""); setError(""); } }} aria-pressed={kind === choice} className={`touch-target rounded-xl border px-3 py-2.5 text-xs font-semibold capitalize flex items-center justify-center gap-2 ${kind === choice ? "border-foreground/40 bg-foreground/10 text-foreground" : "border-border text-muted-foreground"}`}>{choice === "cardio" ? <Footprints className="w-4 h-4" aria-hidden="true" /> : <Dumbbell className="w-4 h-4" aria-hidden="true" />}{choice}</button>)}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="min-w-0 text-xs font-medium space-y-1.5 sm:col-span-2"><label htmlFor="exercise-search">Find an exercise</label><input id="exercise-search" type="search" value={activityQuery} onChange={e => setActivityQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.preventDefault(); }} placeholder={kind === "cardio" ? "Filter by activity or pace (e.g. run 9 mph)" : "Filter by exercise (e.g. bench press)"} className={fieldClass} aria-describedby="exercise-search-feedback" /><span id="exercise-search-feedback" aria-live="polite" className="block text-[11px] font-normal text-muted-foreground">{matches === 0 ? "No matching exercises." : `${matches} ${matches === 1 ? "exercise" : "exercises"} available. Choose one below.`}</span></div>
        <label className="min-w-0 text-xs font-medium space-y-1.5"><span>Activity / exercise</span><select value={name} onChange={e => { const value = e.target.value; setName(value); if (value !== CUSTOM_ENTRY) setCustomName(""); const presetChoice = savedChoices.find(choice => choice.kind === kind && `preset:${choice.id}` === value); if (presetChoice) { setExplicitMet(presetChoice.met === undefined ? "" : String(presetChoice.met)); setDuration(presetChoice.durationMinutes === undefined ? "" : String(presetChoice.durationMinutes)); setDistance(presetChoice.distanceKm === undefined ? "" : String(presetChoice.distanceKm)); setDistanceUnit("km"); setManualSpeed(presetChoice.speedMph === undefined ? "" : String(presetChoice.speedMph)); setAverageWatts(presetChoice.averageWatts === undefined ? "" : String(presetChoice.averageWatts)); setResistance(presetChoice.resistance === undefined ? "" : String(presetChoice.resistance)); setOverrideEnabled(false); setCaloriesOverride(""); } }} className={fieldClass}><option value="">Choose {kind === "cardio" ? "an activity" : "an exercise"}</option>{editing?.kind === kind && <option value={SAVED_ENTRY}>{editing.name} (saved entry)</option>}{selectedOutsideFilter && <option value={selectedActivity.name}>{selectedActivity.name}</option>}{listChoices.map(choice => <option key={`saved:${choice.id}`} value={`preset:${choice.id}`}>{choice.name} (saved)</option>)}{groups.map(group => <optgroup key={group.label} label={group.label}>{group.activities.map(activity => <option key={activity.name} value={activity.name}>{activity.name}</option>)}</optgroup>)}<option value={CUSTOM_ENTRY}>Custom {kind === "cardio" ? "activity" : "exercise"}…</option></select></label>
        {name === CUSTOM_ENTRY && <label className="text-xs font-medium space-y-1.5"><span>Custom {kind === "cardio" ? "activity" : "exercise"} name</span><input required maxLength={120} value={customName} onChange={e => setCustomName(e.target.value)} className={fieldClass} placeholder={kind === "cardio" ? "e.g. Trail run" : "e.g. Kettlebell complex"} /></label>}
        <label className="text-xs font-medium space-y-1.5"><span>Date</span><input required type="date" value={selectedDate} disabled={sessionDate} onChange={e => setDate(e.target.value)} className={fieldClass} /></label>
        {kind === "strength" && <><label className="text-xs font-medium space-y-1.5"><span>Sets</span><input required type="number" min="1" max="999" step="1" value={sets} onChange={e => setSets(e.target.value)} className={fieldClass} /></label><label className="text-xs font-medium space-y-1.5"><span>Reps per set</span><input required type="number" min="1" max="9999" step="1" value={reps} onChange={e => setReps(e.target.value)} className={fieldClass} /></label><label className="text-xs font-medium space-y-1.5"><span>Weight lifted ({weightUnit}) <span className="text-muted-foreground font-normal">(optional)</span></span><input type="number" min="0" step="0.1" value={weightInput ?? (weightKg === undefined ? "" : Number((weightUnit === "lb" ? weightKg * KG_TO_LB : weightKg).toFixed(1)))} onChange={e => setWeightInput(e.target.value)} placeholder={`e.g. 40 ${weightUnit}`} className={fieldClass} /></label></>}
        <label className="text-xs font-medium space-y-1.5"><span>Duration (minutes){kind === "strength" && <span className="text-muted-foreground font-normal"> (optional)</span>}</span><input required={kind === "cardio"} type="number" min="0.1" max={MAX_WORKOUT_MINUTES} step="any" value={duration} onChange={e => setDuration(e.target.value)} placeholder="30" className={fieldClass} /></label>
        {kind === "cardio" && <><label className="text-xs font-medium space-y-1.5"><span>Distance <span className="text-muted-foreground font-normal">(optional)</span></span><div className="flex gap-2"><input aria-label={`Distance (${distanceUnit})`} type="number" min="0" step="any" value={distance} onChange={e => setDistance(e.target.value)} placeholder={distanceUnit === "mi" ? "2" : "5"} className={fieldClass} /><select aria-label="Distance unit" value={distanceUnit} onChange={e => { const mi = e.target.value === "mi"; if (distance !== "") setDistance(String(Number(distance) * (mi ? 1 / 1.609344 : 1.609344))); setDistanceUnit(mi ? "mi" : "km"); }} className="rounded-xl border border-border bg-background px-2 text-xs"><option value="km">km</option><option value="mi">miles</option></select></div></label><label className="text-xs font-medium space-y-1.5"><span>Average speed (mph) <span className="text-muted-foreground font-normal">(optional)</span></span><input aria-label="Average speed (mph)" type="number" min="0" step="any" value={derivedSpeed !== undefined ? Number(derivedSpeed.toFixed(2)) : manualSpeed || (editing?.speedMph !== undefined ? editing.speedMph : "")} onChange={e => { setManualSpeed(e.target.value); if (e.target.value) setDistance(""); }} placeholder="e.g. 6" className={fieldClass} /></label>{speed !== undefined && <p className="sm:col-span-2 text-xs text-muted-foreground" aria-live="polite">Average speed: {speed.toFixed(2)} mph</p>}</>}
        {kind === "cardio" && <><label className="text-xs font-medium space-y-1.5"><span>Average power (W) <span className="text-muted-foreground font-normal">(optional)</span></span><input type="number" min="0" step="any" value={averageWatts} onChange={e => setAverageWatts(e.target.value)} className={fieldClass} /></label><label className="text-xs font-medium space-y-1.5"><span>Resistance <span className="text-muted-foreground font-normal">(optional)</span></span><input type="number" min="0" step="any" value={resistance} onChange={e => setResistance(e.target.value)} className={fieldClass} /></label></>}
        <label className="text-xs font-medium space-y-1.5"><span>Body weight ({weightUnit})</span><input type="number" min="0.1" max={weightUnit === "lb" ? 2204.62 : 1000} step="any" value={bodyWeight || (isWorkoutBodyWeight(availableWeight) ? Number((weightUnit === "lb" ? availableWeight * KG_TO_LB : availableWeight).toFixed(2)) : "")} onChange={e => setBodyWeight(e.target.value)} placeholder="For the calorie estimate" className={fieldClass} /></label>
        <label className="text-xs font-medium space-y-1.5"><span>MET value <span className="text-muted-foreground font-normal">(optional override)</span></span><input type="number" min="0.1" max="30" step="any" value={explicitMet} onChange={e => setExplicitMet(e.target.value)} placeholder={met ? String(met) : "Enter MET"} className={fieldClass} /></label>
      </div>
      {(name === CUSTOM_ENTRY || !savedChoices.some(choice => choice.name === selectedName && choice.kind === kind)) && <label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={saveAsReusable} onChange={e => setSaveAsReusable(e.target.checked)} />Save this custom workout for reuse</label>}
      <section className="rounded-xl border border-border bg-surface-sub px-3 py-2.5" aria-label="Calorie estimate"><div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold"><span>{overrideEnabled ? "Calories to record" : "Estimated calories burned"}</span><output aria-live="polite" className="text-sm font-bold tabular-nums">{estimate === undefined ? "—" : `${estimate.toLocaleString()} kcal`}</output></div><p className="mt-1 text-[11px] text-muted-foreground">{caloriesEstimate === undefined ? "Choose an activity, enter duration and body weight for an estimate, or record calories directly." : "Estimated from activity intensity, duration, and body weight. Actual burn varies."}</p><label className="mt-2 flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked={overrideEnabled} onChange={e => { setOverrideEnabled(e.target.checked); if (!e.target.checked) setCaloriesOverride(""); }} />Enter calories manually</label>{overrideEnabled && <div className="mt-2 flex items-end gap-2"><label className="flex-1 text-xs font-medium space-y-1"><span>Calories burned</span><input required type="number" min="0" max="100000" step="1" value={caloriesOverride} onChange={e => setCaloriesOverride(e.target.value)} className={fieldClass} /></label><button type="button" onClick={() => { setOverrideEnabled(false); setCaloriesOverride(""); }} className="touch-target rounded-full border border-border px-3 min-h-[40px] text-xs">Reset</button></div>}<p className="mt-1 text-[11px] text-muted-foreground">Source: <a href="https://pacompendium.com/adult-compendium/" target="_blank" rel="noreferrer" className="underline underline-offset-2">2024 Adult Compendium</a>.</p></section>

      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2"><button type="submit" disabled={saving} className="touch-target px-4 min-h-[40px] rounded-full bg-foreground text-background text-xs font-semibold disabled:opacity-50">{saving ? "Saving…" : submitLabel ?? (editing ? "Save changes" : "Add workout")}</button>{(onCancel || editing) && <button type="button" onClick={onCancel} className="touch-target px-4 min-h-[40px] rounded-full liquid-pill-glass text-xs font-semibold">Cancel</button>}</div>
    </form>
  </section>;
}
