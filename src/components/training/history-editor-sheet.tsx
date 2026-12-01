"use client";

import { useId, useState, type FormEvent } from "react";
import { Pencil } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { WorkoutForm } from "@/components/workouts/workout-form";
import { editCompletedSession, type SetPatch } from "@/lib/training/repo";
import { sessionTitle } from "@/lib/training/session-title";
import type { ManualWorkout } from "@/lib/workouts/model";
import type { WorkoutSession, WorkoutSet } from "@/types/training";

export type HistoryEditor = { session: WorkoutSession } & (
  { activity: ManualWorkout; sets?: never } | { sets: WorkoutSet[]; activity?: never }
);

const fieldClass = "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-sm";
const setFields = [
  { key: "reps", label: "Reps", min: 0, max: 1000, step: 1 },
  { key: "weightKg", label: "Weight (kg)", min: 0, max: 2000, step: "any" },
  { key: "rpe", label: "RPE", min: 1, max: 10, step: "any" },
] as const;

export function HistoryEditorSheet({ editor, onClose }: { editor: HistoryEditor | null; onClose: () => void }) {
  const formId = useId();
  const notesId = useId();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const close = () => {
    if (saving) return;
    setError("");
    onClose();
  };
  const saveDetails = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editor?.sets || saving) return;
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
      await editCompletedSession(editor.session.id, { date: read("date"), title: read("title"), notes: read("notes"), sets });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't save this workout. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet solid open={editor !== null} title={editor?.activity ? "Edit exercise" : "Edit workout"}
      subtitle={editor ? sessionTitle(editor.session) : undefined} onClose={close} icon={<Pencil size={16} aria-hidden="true" />}
      footer={editor?.sets && (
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
      {editor?.activity && (
        <WorkoutForm key={`${editor.session.id}:${editor.activity.id}`} editing={editor.activity} date={editor.session.date}
          onCancel={close} onSave={async activity => {
            setSaving(true);
            try { await editCompletedSession(editor.session.id, { activity }); onClose(); }
            finally { setSaving(false); }
          }} />
      )}
      {editor?.sets && (
        <form id={formId} key={editor.session.id} onSubmit={saveDetails} className="space-y-4 pb-1">
          <label className="block space-y-1 text-xs font-medium">
            <span>Workout name</span>
            <input name="title" defaultValue={editor.session.title ?? ""} placeholder={sessionTitle({ ...editor.session, title: undefined })}
              maxLength={80} className={fieldClass} />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Date</span>
            <input type="date" name="date" required defaultValue={editor.session.date} className={fieldClass} />
          </label>
          <div className="space-y-1 text-xs font-medium">
            <label className="block" htmlFor={notesId}>Notes</label>
            <textarea id={notesId} name="notes" rows={3} defaultValue={editor.session.notes ?? ""} className={fieldClass} />
          </div>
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
      )}
    </BottomSheet>
  );
}
