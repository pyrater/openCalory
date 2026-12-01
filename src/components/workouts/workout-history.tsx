"use client";

import { useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronDown, Pencil, Trash2 } from "lucide-react";
import { formatWeight } from "@/components/trends/chart-utils";
import { db } from "@/lib/db/opencalory-db";
import { formatShortDateEs } from "@/lib/training/weekdays";
import type { ManualWorkout, Workout } from "@/lib/workouts/model";
import type { WorkoutSession } from "@/types/training";

export type HistoryEntry = { date: string } & (
  { session: WorkoutSession; workout?: never } | { workout: Workout; session?: never }
);

export function workoutDetails(item: Workout, weightUnit: "lb" | "kg") {
  const strength = item.kind === "strength" ? item : null;
  const estimated = item.source === "manual" && item.estimateWeightKg !== undefined && item.caloriesOverride === undefined;
  return [
    strength?.sets !== undefined && strength.reps !== undefined && `${strength.sets} sets × ${strength.reps} reps`,
    strength?.weightKg !== undefined && formatWeight(strength.weightKg, weightUnit),
    item.durationMinutes !== undefined && `${Number(item.durationMinutes.toFixed(1))} min`,
    item.distanceKm ? `${item.distanceKm.toFixed(2)} km` : null,
    item.calories !== undefined && `${Math.round(item.calories)} kcal ${estimated ? "estimated" : "recorded"}`,
  ].filter(Boolean).join(" · ");
}

interface WorkoutHistoryProps {
  entries: readonly HistoryEntry[];
  renderSession: (session: WorkoutSession) => ReactNode;
  onEdit: (item: ManualWorkout) => void;
  onDelete: (id: string) => void;
}

export function WorkoutHistory({ entries, renderSession, onEdit, onDelete }: WorkoutHistoryProps) {
  const goals = useLiveQuery(() => db.userGoals.get("active"), []);
  const weightUnit = goals?.weightUnit === "lb" ? "lb" : "kg";
  return (
    <ul className="space-y-2">
      {entries.map(({ session, workout }) => session ? (
        <li key={`session:${session.id}`}>{renderSession(session)}</li>
      ) : (
        <li key={`workout:${workout.id}`}>
          <ActivityCard workout={workout} weightUnit={weightUnit} onEdit={onEdit} onDelete={onDelete} />
        </li>
      ))}
    </ul>
  );
}

function ActivityCard({ workout, weightUnit, onEdit, onDelete }: Pick<WorkoutHistoryProps, "onEdit" | "onDelete"> & {
  workout: Workout;
  weightUnit: "lb" | "kg";
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const details = workoutDetails(workout, weightUnit);
  return (
    <article className="bg-card border border-border/50 rounded-2xl p-4">
      <button type="button" onClick={() => { setOpen(!open); setConfirm(false); }} aria-expanded={open} className="w-full flex items-center justify-between gap-2 text-left">
        <div className="min-w-0">
          <h3 className="text-base font-semibold break-words">{workout.name}</h3>
          <p className="text-[11px] text-muted-foreground">
            {formatShortDateEs(workout.date)} · {workout.source === "garmin" ? "Garmin" : "Manual"} · {workout.kind === "cardio" ? "Cardio" : "Strength"}
          </p>
        </div>
        <ChevronDown className={`w-4 h-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-muted-foreground tabular-nums">{details || "No additional details recorded."}</p>
          {workout.source === "manual" && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => onEdit(workout)} aria-label={`Edit ${workout.name}`} className="inline-flex min-h-11 items-center gap-1 px-3 rounded-full liquid-pill-glass text-xs">
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit
              </button>
              <button type="button" onClick={() => confirm ? onDelete(workout.id) : setConfirm(true)} aria-label={`${confirm ? "Confirm delete" : "Delete"} ${workout.name}`} className="inline-flex min-h-11 items-center gap-1 px-3 rounded-full liquid-pill-glass text-xs text-destructive">
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> {confirm ? "Confirm delete" : "Delete"}
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}
