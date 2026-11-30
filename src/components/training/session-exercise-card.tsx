"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Check, MoreHorizontal, Plus, StickyNote, Trash2 } from "lucide-react";
import { DraftInput, DraftTextarea } from "./draft-input";
import {
  addSet,
  deleteSet,
  moveSessionExercise,
  removeExerciseFromSession,
  setSetCompleted,
  updateSessionExerciseNotes,
  updateSet,
} from "@/lib/training/repo";
import { useRestTimerStore } from "@/stores/rest-timer-store";
import { triggerHaptic } from "@/lib/motion";
import type { SessionExercise, WorkoutSet } from "@/types/training";

export function parseDecimal(value: string): number | null {
  const trimmed = value.trim().replace(",", ".");
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function formatKg(kg: number | null | undefined): string {
  if (kg === null || kg === undefined) return "";
  return Number.isInteger(kg) ? String(kg) : String(Math.round(kg * 100) / 100).replace(".", ",");
}

export function formatSetShort(set: Pick<WorkoutSet, "weightKg" | "reps">): string {
  if (set.reps === null && set.weightKg === null) return "—";
  const w = set.weightKg !== null ? `${formatKg(set.weightKg)} kg` : "PC";
  return `${w} × ${set.reps ?? "?"}`;
}

const RPE_OPTIONS = ["", "6", "6.5", "7", "7.5", "8", "8.5", "9", "9.5", "10"];

export interface SessionExerciseCardProps {
  sessionId: string;
  exercise: SessionExercise;
  sets: WorkoutSet[];
  previousSets: WorkoutSet[];
  isFirst: boolean;
  isLast: boolean;
  /** Contenido extra (sugerencia de progression, récords…). */
  extra?: React.ReactNode;
  /** Etiqueta por set (e.g. "PR"). */
  setBadge?: (set: WorkoutSet) => React.ReactNode;
  onSetCompleted?: (set: WorkoutSet) => void;
}

export function SessionExerciseCard({
  sessionId,
  exercise,
  sets,
  previousSets,
  isFirst,
  isLast,
  extra,
  setBadge,
  onSetCompleted,
}: SessionExerciseCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(Boolean(exercise.notes));
  const startRest = useRestTimerStore((s) => s.start);
  const doneCount = sets.filter((s) => s.completed).length;

  const toggle = async (set: WorkoutSet) => {
    triggerHaptic(set.completed ? 6 : 14);
    const updated = await setSetCompleted(set.id, !set.completed);
    if (updated.completed) {
      if (exercise.restSec > 0) startRest(exercise.restSec, exercise.exerciseName);
      // La siguiente set vacía hereda peso y reps: menos tecleo entre sets
      const next = sets[sets.findIndex((x) => x.id === set.id) + 1];
      if (next && !next.completed && next.weightKg === null && next.reps === null) {
        void updateSet(next.id, { weightKg: updated.weightKg, reps: updated.reps });
      }
      onSetCompleted?.(updated);
    }
  };

  return (
    <section
      aria-label={exercise.exerciseName}
      className="bg-card border border-border/50 rounded-2xl p-3.5 sm:p-4 space-y-3"
      data-testid="session-exercise"
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-foreground leading-tight">{exercise.exerciseName}</h3>
          <Link href={`/workouts/training/exercise?id=${encodeURIComponent(exercise.exerciseId)}`} className="text-[11px] text-muted-foreground underline underline-offset-2">Records &amp; progress</Link>
          <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
            {exercise.targetSets} × {exercise.repMin}–{exercise.repMax} reps · rest {exercise.restSec} s ·{" "}
            {doneCount}/{sets.length} completed
          </p>
          {previousSets.length > 0 && (
            <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
              Previous: {previousSets.map(formatSetShort).join(" · ")}
            </p>
          )}
        </div>
        <div className="relative shrink-0">
          <button
            type="button"
            aria-label={`Opciones de ${exercise.exerciseName}`}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="w-9 h-9 rounded-full liquid-pill-glass flex items-center justify-center"
          >
            <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-10 z-20 w-48 surface-elevated-sheet rounded-2xl p-1.5 text-sm shadow-lg">
              <button type="button" disabled={isFirst} onClick={() => { setMenuOpen(false); void moveSessionExercise(sessionId, exercise.id, -1); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-surface-sub disabled:opacity-40">
                <ArrowUp className="w-4 h-4" aria-hidden="true" /> Move up
              </button>
              <button type="button" disabled={isLast} onClick={() => { setMenuOpen(false); void moveSessionExercise(sessionId, exercise.id, 1); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-surface-sub disabled:opacity-40">
                <ArrowDown className="w-4 h-4" aria-hidden="true" /> Move down
              </button>
              <button type="button" onClick={() => { setMenuOpen(false); setNotesOpen(true); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-surface-sub">
                <StickyNote className="w-4 h-4" aria-hidden="true" /> Exercise note
              </button>
              <button type="button" onClick={() => { setMenuOpen(false); void removeExerciseFromSession(sessionId, exercise.id); }} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-surface-sub text-destructive">
                <Trash2 className="w-4 h-4" aria-hidden="true" /> Remove from session
              </button>
            </div>
          )}
        </div>
      </header>

      {extra}

      <div className="space-y-1.5">
        <div className="grid grid-cols-[1.5rem_1fr_1fr_4.2rem_2.75rem] gap-1.5 px-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span>#</span>
          <span>kg</span>
          <span>Reps</span>
          <span>RPE</span>
          <span className="sr-only">Hecha</span>
        </div>
        {sets.map((set, idx) => {
          const prev = previousSets[idx];
          return (
            <div key={set.id} className="space-y-1">
              <div
                className={`grid grid-cols-[1.5rem_1fr_1fr_4.2rem_2.75rem] gap-1.5 items-center rounded-xl ${
                  set.completed ? "bg-foreground/[0.07]" : ""
                }`}
                data-testid="set-row"
              >
                <span className="text-xs font-semibold text-muted-foreground tabular-nums text-center">{idx + 1}</span>
                <DraftInput
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="next"
                  value={formatKg(set.weightKg)}
                  placeholder={prev?.weightKg != null ? formatKg(prev.weightKg) : "kg"}
                  onCommit={(v) => updateSet(set.id, { weightKg: parseDecimal(v) })}
                  aria-label={`Weight for set ${idx + 1}`}
                  className="h-11 w-full rounded-xl bg-background border border-border text-center text-base font-semibold tabular-nums"
                />
                <DraftInput
                  type="text"
                  inputMode="numeric"
                  enterKeyHint="done"
                  value={set.reps === null ? "" : String(set.reps)}
                  placeholder={prev?.reps != null ? String(prev.reps) : `${exercise.repMin}-${exercise.repMax}`}
                  onCommit={(v) => updateSet(set.id, { reps: parseDecimal(v) })}
                  aria-label={`Reps for set ${idx + 1}`}
                  className="h-11 w-full rounded-xl bg-background border border-border text-center text-base font-semibold tabular-nums"
                />
                <select
                  value={set.rpe === null ? "" : String(set.rpe)}
                  onChange={(e) => void updateSet(set.id, { rpe: parseDecimal(e.target.value) })}
                  aria-label={`RPE for set ${idx + 1}`}
                  className="h-11 w-full rounded-xl bg-background border border-border text-center text-sm tabular-nums"
                >
                  {RPE_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {o === "" ? "–" : o.replace(".", ",")}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void toggle(set)}
                  aria-pressed={set.completed}
                  aria-label={`${set.completed ? "Unmark" : "Mark"} set ${idx + 1} complete`}
                  className={`h-11 w-11 rounded-xl flex items-center justify-center transition-colors ${
                    set.completed ? "bg-foreground text-background" : "liquid-pill-glass text-muted-foreground"
                  }`}
                >
                  <Check className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
                </button>
              </div>
              {set.note && <p className="pl-2 text-[11px] text-muted-foreground">{set.note}</p>}
              <DraftInput
                type="text"
                value={set.note ?? ""}
                placeholder={`Note for set ${idx + 1} (optional)`}
                onCommit={(value) => updateSet(set.id, { note: value.trim() || undefined })}
                aria-label={`Note for set ${idx + 1}`}
                className="h-8 w-full rounded-lg bg-background/70 border border-border/70 px-2 text-xs"
              />
              {setBadge?.(set)}
            </div>
          );
        })}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            void addSet(sessionId, exercise.id);
          }}
          className="flex-1 h-10 rounded-full liquid-pill-glass text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add set
        </button>
        {sets.length > 0 && (
          <button
            type="button"
            onClick={() => void deleteSet(sets[sets.length - 1].id)}
            aria-label="Delete last set"
            className="h-10 w-10 rounded-full liquid-pill-glass flex items-center justify-center text-muted-foreground"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {notesOpen && (
        <DraftTextarea
          value={exercise.notes ?? ""}
          onCommit={(v) => updateSessionExerciseNotes(sessionId, exercise.id, v)}
          placeholder="Exercise notes (grip, feel, machine setup…)"
          aria-label={`Notes for ${exercise.exerciseName}`}
          rows={2}
          className="w-full rounded-xl bg-background border border-border p-2.5 text-base sm:text-sm"
        />
      )}
    </section>
  );
}
