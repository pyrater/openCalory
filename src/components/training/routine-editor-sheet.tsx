"use client";

import React, { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowDown, ArrowUp, ClipboardList, Plus, Trash2 } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { DraftInput } from "./draft-input";
import { ExercisePickerSheet } from "./exercise-picker-sheet";
import { useExerciseNames } from "./use-exercise-names";
import { trainingDb as db } from "@/lib/training/training-db";
import {
  addRoutineExercise,
  deleteRoutine,
  moveRoutineExercise,
  patchRoutineExercise,
  removeRoutineExercise,
  updateRoutine,
} from "@/lib/training/repo";
import { WEEKDAY_SHORT, WEEKDAY_ORDER } from "@/lib/training/weekdays";
import { triggerHaptic } from "@/lib/motion";

export interface RoutineEditorSheetProps {
  routineId: string | null;
  onClose: () => void;
}

const numberFieldClass =
  "w-full h-9 px-2 rounded-lg bg-background border border-border text-center text-base sm:text-sm tabular-nums";

export function RoutineEditorSheet({ routineId, onClose }: RoutineEditorSheetProps) {
  const routine = useLiveQuery(
    () => (routineId ? db.workoutRoutines.get(routineId) : undefined),
    [routineId]
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const exerciseName = useExerciseNames(Boolean(routine?.exercises.length));
  const [confirmDelete, setConfirmDelete] = useState(false);

  const open = routineId !== null;

  const move = (exerciseId: string, dir: -1 | 1) => {
    if (!routine) return;
    triggerHaptic(6);
    void moveRoutineExercise(routine.id, exerciseId, dir);
  };

  return (
    <>
      <BottomSheet
        open={open && !pickerOpen}
        onClose={onClose}
        title={routine?.name || "Routine"}
        subtitle="Changes save automatically"
        icon={<ClipboardList className="w-4 h-4" aria-hidden="true" />}
        dataTestId="routine-editor"
        size="lg"
        footer={
          <div className="flex gap-2">
            {confirmDelete ? (
              <button
                type="button"
                onClick={async () => {
                  if (!routine) return;
                  await deleteRoutine(routine.id);
                  setConfirmDelete(false);
                  onClose();
                }}
                className="h-11 px-4 rounded-full bg-destructive/90 text-white text-xs font-semibold"
              >
                Confirm delete
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete routine"
                className="h-11 w-11 rounded-full liquid-pill-glass flex items-center justify-center text-muted-foreground"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-11 rounded-full liquid-pill-primary text-sm font-semibold"
            >
              Done
            </button>
          </div>
        }
      >
        {routine ? (
          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Name</span>
              <DraftInput
                value={routine.name}
                onCommit={(name) => updateRoutine(routine.id, { name: name.trim() || "Unnamed routine" })}
                aria-label="Routine name"
                className="w-full h-11 px-3.5 rounded-xl bg-background border border-border text-base"
              />
            </label>

            <fieldset className="space-y-1.5">
              <legend className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Weekdays
              </legend>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_ORDER.map((day) => {
                  const active = routine.weekdays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-pressed={active}
                      aria-label={WEEKDAY_SHORT[day].long}
                      onClick={() => {
                        triggerHaptic(6);
                        const weekdays = active
                          ? routine.weekdays.filter((d) => d !== day)
                          : WEEKDAY_ORDER.filter((d) => d === day || routine.weekdays.includes(d));
                        void updateRoutine(routine.id, { weekdays });
                      }}
                      className={`h-10 rounded-xl text-sm font-semibold ${
                        active ? "bg-foreground text-background" : "liquid-pill-glass text-muted-foreground"
                      }`}
                    >
                      {WEEKDAY_SHORT[day].letter}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Exercises ({routine.exercises.length})
                </span>
              </div>

              {routine.exercises.length === 0 && (
                <p className="text-sm text-muted-foreground bg-surface-sub/50 rounded-xl p-4 text-center">
                  Add exercises from the catalog, then set the set count, rep range, rest interval, and weight increment.
                </p>
              )}

              <ol className="space-y-2">
                {routine.exercises.map((ex, idx) => (
                  <li key={ex.id} className="bg-surface-sub border border-border rounded-2xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground min-w-0 truncate">
                        {idx + 1}. {exerciseName(ex)}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button type="button" aria-label="Move up" onClick={() => move(ex.id, -1)} disabled={idx === 0} className="w-8 h-8 rounded-full liquid-pill-glass flex items-center justify-center disabled:opacity-30">
                          <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button type="button" aria-label="Move down" onClick={() => move(ex.id, 1)} disabled={idx === routine.exercises.length - 1} className="w-8 h-8 rounded-full liquid-pill-glass flex items-center justify-center disabled:opacity-30">
                          <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${exerciseName(ex)}`}
                          onClick={() => void removeRoutineExercise(routine.id, ex.id)}
                          className="w-8 h-8 rounded-full liquid-pill-glass flex items-center justify-center text-muted-foreground"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5 text-center">
                      {(
                        [
                          ["sets", "Sets", "1"],
                          ["repMin", "Min reps", "1"],
                          ["repMax", "Max reps", "1"],
                          ["restSec", "Rest (s)", "15"],
                          ["weightIncrementKg", "+kg", "0.5"],
                        ] as const
                      ).map(([field, label, step]) => (
                        <label key={field} className="space-y-1">
                          <span className="block text-[10px] text-muted-foreground leading-tight">{label}</span>
                          <DraftInput
                            type="text"
                            inputMode={step === "0.5" ? "decimal" : "numeric"}
                            value={String(ex[field])}
                            onCommit={(v) => {
                              const n = Number(v.replace(",", "."));
                              if (Number.isFinite(n)) void patchRoutineExercise(routine.id, ex.id, { [field]: n });
                            }}
                            aria-label={`${label} for ${exerciseName(ex)}`}
                            className={numberFieldClass}
                          />
                        </label>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>

              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="w-full h-11 rounded-full liquid-pill-glass text-sm font-semibold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add exercise
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
      </BottomSheet>

      <ExercisePickerSheet
        open={open && pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(picked) => {
          if (routine) void addRoutineExercise(routine.id, picked);
          setPickerOpen(false);
        }}
      />
    </>
  );
}
