"use client";

import { useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Pencil } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { WorkoutForm } from "@/components/workouts/workout-form";
import { editCompletedSession, type SetPatch } from "@/lib/training/repo";
import { sessionTitle } from "@/lib/training/session-title";
import type { ManualWorkout } from "@/lib/workouts/model";
import type { WorkoutSession, WorkoutSet } from "@/types/training";

export interface HistoryEditor { session: WorkoutSession; sets: WorkoutSet[] }

const fieldClass = "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-sm";
const setFields = [
  { key: "reps", label: "Reps", min: 0, max: 1000, step: 1 },
  { key: "weightKg", label: "Weight (kg)", min: 0, max: 2000, step: "any" },
  { key: "rpe", label: "RPE", min: 1, max: 10, step: "any" },
] as const;

export function HistoryEditorSheet({ editor, onClose }: { editor: HistoryEditor | null; onClose: () => void }) {
  return editor && <CompletedWorkoutEditor key={editor.session.id} editor={editor} onClose={onClose} />;
}

function CompletedWorkoutEditor({ editor, onClose }: { editor: HistoryEditor; onClose: () => void }) {
  const formId = useId();
  const notesId = useId();
  const [date, setDate] = useState(editor.session.date);
  const [activities, setActivities] = useState(editor.session.activities ?? []);
  const [activityEditor, setActivityEditor] = useState<{ activity?: ManualWorkout } | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const activityHeading = useRef<HTMLHeadingElement>(null);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    if (activityEditor) activityHeading.current?.focus();
    else if (returnFocus.current) {
      (returnFocus.current.isConnected ? returnFocus.current : addButton.current)?.focus();
      returnFocus.current = null;
    }
  }, [activityEditor]);
  const close = () => {
    if (saving) return;
    if (activityEditor) setActivityEditor(null);
    else onClose();
  };
  const saveDetails = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (activityEditor || saving) return;
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "");
    const sets = editor.sets.flatMap(set => {
      const patch: SetPatch = {};
      for (const { key } of setFields) {
        const raw = read(`${set.id}-${key}`);
        const value = raw === "" ? null : Number(raw);
        if (value !== set[key]) patch[key] = value;
      }
      const note = read(`${set.id}-note`).trim();
      if (note !== (set.note ?? "")) patch.note = note;
      return Object.keys(patch).length ? [{ id: set.id, patch }] : [];
    });
    setSaving(true);
    setError("");
    try {
      await editCompletedSession(editor.session.id, {
        date, title: read("title"), notes: read("notes"), sets, activities, expectedUpdatedAt: editor.session.updatedAt,
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't save this workout. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet solid open title="Edit workout" subtitle={sessionTitle(editor.session)} onClose={close} icon={<Pencil size={16} aria-hidden="true" />}
      footer={!activityEditor && (
        <div className="space-y-2">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" form={formId} disabled={saving} className="min-h-11 rounded-full bg-foreground px-4 text-xs font-semibold text-background disabled:opacity-50">
              {saving ? "Saving…" : "Save changes"}
            </button>
            <button type="button" disabled={saving} onClick={close} className="min-h-11 rounded-full liquid-pill-glass px-4 text-xs font-semibold">Cancel</button>
          </div>
        </div>
      )}>
      {activityEditor && <div className="space-y-2">
        <h3 ref={activityHeading} tabIndex={-1} className="text-sm font-semibold">{activityEditor.activity ? `Edit ${activityEditor.activity.name}` : "Add an activity"}</h3>
        <WorkoutForm editing={activityEditor.activity} workoutDate={date || editor.session.date}
          submitLabel={activityEditor.activity ? "Apply activity changes" : "Add to workout"} onCancel={close}
          onSave={async activity => {
            setActivities(current => current.some(entry => entry.id === activity.id)
              ? current.map(entry => entry.id === activity.id ? activity : entry) : [...current, activity]);
            setActivityEditor(null);
          }} />
      </div>}
      <div hidden={activityEditor !== null}>
        <form id={formId} onSubmit={saveDetails} className="space-y-4 pb-1">
          <label className="block space-y-1 text-xs font-medium">
            <span>Workout name</span>
            <input name="title" defaultValue={editor.session.title ?? ""} placeholder={sessionTitle({ ...editor.session, title: undefined })}
              maxLength={80} className={fieldClass} />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Date</span>
            <input type="date" name="date" required value={date} onChange={event => setDate(event.target.value)} className={fieldClass} />
          </label>
          <div className="space-y-1 text-xs font-medium">
            <label className="block" htmlFor={notesId}>Notes</label>
            <textarea id={notesId} name="notes" rows={3} defaultValue={editor.session.notes ?? ""} className={fieldClass} />
          </div>
          <fieldset className="space-y-2 border-t border-border pt-2" disabled={saving}>
            <legend className="text-sm font-semibold">Activities</legend>
            {activities.length === 0 && <p className="text-xs text-muted-foreground">No activities logged.</p>}
            {activities.map(activity => (
              <div key={activity.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-sub p-2">
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium">{activity.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {[activity.kind === "strength" ? `${activity.sets} × ${activity.reps}` : "Cardio",
                      activity.durationMinutes !== undefined ? `${activity.durationMinutes} min` : null,
                      activity.calories !== undefined ? `${activity.calories} kcal` : null].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" aria-label={`Edit ${activity.name}`} className="min-h-11 rounded-full liquid-pill-glass px-3 text-xs"
                    onClick={event => { returnFocus.current = event.currentTarget; setActivityEditor({ activity }); }}>Edit</button>
                  <button type="button" aria-label={`Remove ${activity.name}`} className="min-h-11 rounded-full liquid-pill-glass px-3 text-xs text-destructive"
                    onClick={() => { setActivities(current => current.filter(entry => entry.id !== activity.id)); addButton.current?.focus(); }}>Remove</button>
                </div>
              </div>
            ))}
            <button ref={addButton} type="button" className="min-h-11 rounded-full liquid-pill-glass px-3 text-xs font-semibold"
              onClick={event => { returnFocus.current = event.currentTarget; setActivityEditor({}); }}>Add activity</button>
          </fieldset>
          {editor.session.exercises.slice().sort((a, b) => a.order - b.order).map(ex => {
            const sets = editor.sets.filter(set => set.sessionExerciseId === ex.id).sort((a, b) => a.setIndex - b.setIndex);
            return sets.length > 0 && (
              <fieldset key={ex.id} className="space-y-2 border-t border-border pt-2">
                <legend className="text-sm font-semibold">{ex.exerciseName}</legend>
                {sets.map(set => (
                  <fieldset key={set.id} className="space-y-2 rounded-xl bg-surface-sub p-2">
                    <legend className="px-1 text-xs font-semibold">Set {set.setIndex + 1}</legend>
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                      {setFields.map(({ key, label, ...bounds }) => (
                        <label key={key} className="min-w-0 space-y-1 text-xs">
                          <span>{label}</span>
                          <input type="number" name={`${set.id}-${key}`} defaultValue={set[key] ?? ""} {...bounds} className={fieldClass} />
                        </label>
                      ))}
                    </div>
                    <label className="block space-y-1 text-xs">
                      <span>Set note</span>
                      <input name={`${set.id}-note`} defaultValue={set.note ?? ""} className={fieldClass} />
                    </label>
                  </fieldset>
                ))}
              </fieldset>
            );
          })}
        </form>
      </div>
    </BottomSheet>
  );
}
