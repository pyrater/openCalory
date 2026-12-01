"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, CheckCircle2, Dumbbell, Pencil, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { ExercisePickerSheet } from "@/components/training/exercise-picker-sheet";
import { WorkoutForm } from "@/components/workouts/workout-form";
import { SessionExerciseCard } from "@/components/training/session-exercise-card";
import { useExerciseNames } from "@/components/training/use-exercise-names";
import { DraftTextarea } from "@/components/training/draft-input";
import { db } from "@/lib/training/training-db";
import { automaticSessionTitle, sessionTitle } from "@/lib/training/session-title";
import {
  addExerciseToSession,
  computeVolumeKg,
  deleteSession,
  finishSession,
  getActiveSession,
  getLastCompletedSetsForExercise,
  removeSessionActivity,
  renameSession,
  saveSessionActivity,
  sessionActivityCalories,
  updateSessionNotes,
  type SessionSummary,
} from "@/lib/training/repo";
import { formatShortDateEs } from "@/lib/training/weekdays";
import { useRestTimerStore } from "@/stores/rest-timer-store";
import { triggerHaptic } from "@/lib/motion";
import type { WorkoutSet } from "@/types/training";
import type { ManualWorkout } from "@/lib/workouts/model";

function useElapsed(startedAt: number | undefined): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);
  if (!startedAt) return "0 min";
  const min = Math.max(0, Math.floor((now - startedAt) / 60000));
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

export default function LiveSessionPage() {
  const router = useRouter();
  const session = useLiveQuery(() => getActiveSession().then((s) => s ?? null), []);
  const exerciseName = useExerciseNames(Boolean(session?.exercises.length));
  const sets = useLiveQuery(
    () => (session ? db.workoutSets.where("sessionId").equals(session.id).toArray() : []),
    [session?.id]
  );
  const exerciseIdsKey = session?.exercises.map((e) => e.exerciseId).join("|") ?? "";
  const previousByExercise = useLiveQuery(async () => {
    if (!session) return {} as Record<string, WorkoutSet[]>;
    const entries = await Promise.all(
      session.exercises.map(
        async (ex) => [ex.exerciseId, await getLastCompletedSetsForExercise(ex.exerciseId, session.id)] as const
      )
    );
    return Object.fromEntries(entries) as Record<string, WorkoutSet[]>;
  }, [session?.id, exerciseIdsKey]);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [activityEditor, setActivityEditor] = useState<ManualWorkout | "new" | null>(null);
  const [activityError, setActivityError] = useState("");
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [titleSaving, setTitleSaving] = useState(false);
  const [titleError, setTitleError] = useState("");
  const [finishOpen, setFinishOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const stopRest = useRestTimerStore((s) => s.stop);
  const elapsed = useElapsed(session?.startedAt);

  const orderedExercises = useMemo(
    () => (session?.exercises ?? []).slice().sort((a, b) => a.order - b.order),
    [session]
  );
  const setsByExercise = useMemo(() => {
    const map = new Map<string, WorkoutSet[]>();
    for (const s of (sets ?? []).slice().sort((a, b) => a.setIndex - b.setIndex)) {
      const list = map.get(s.sessionExerciseId) ?? [];
      list.push(s);
      map.set(s.sessionExerciseId, list);
    }
    return map;
  }, [sets]);

  const completed = (sets ?? []).filter((s) => s.completed);
  const pending = (sets ?? []).length - completed.length;
  const activities = session?.activities ?? [];
  const activityCalories = sessionActivityCalories(activities);

  if (summary) {
    return (
      <AppShell>
        <div className="px-4 sm:px-6 pt-6 pb-8 max-w-xl mx-auto w-full space-y-4">
          <div className="bg-card border border-border/50 rounded-3xl p-6 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 mx-auto text-foreground" aria-hidden="true" />
            <h1 className="text-2xl font-bold tracking-tight">Session saved!</h1>
            {summary.title && <p className="break-words text-sm font-semibold">{summary.title}</p>}
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-surface-sub rounded-2xl p-3">
                <dt className="text-[11px] text-muted-foreground">Sets</dt>
                <dd className="text-xl font-bold tabular-nums">{summary.completedSets}</dd>
              </div>
              <div className="bg-surface-sub rounded-2xl p-3">
                <dt className="text-[11px] text-muted-foreground">Volume</dt>
                <dd className="text-xl font-bold tabular-nums">{Math.round(summary.volumeKg).toLocaleString("en-US")} kg</dd>
              </div>
              <div className="bg-surface-sub rounded-2xl p-3">
                <dt className="text-[11px] text-muted-foreground">Duration</dt>
                <dd className="text-xl font-bold tabular-nums">{summary.durationMin} min</dd>
              </div>
            </dl>
            {summary.activityCalories !== undefined && <p className="text-sm font-semibold">{summary.activityCalories.toLocaleString()} kcal from logged activities</p>}
            {summary.discardedSets > 0 && (
              <p className="text-xs text-muted-foreground">
                {summary.discardedSets} incomplete sets were discarded.
              </p>
            )}
          </div>
          <Link href="/workouts/training" className="block w-full h-12 rounded-full liquid-pill-primary text-sm font-semibold text-center leading-[3rem]">
            Back to training
          </Link>
        </div>
      </AppShell>
    );
  }

  if (session === undefined) {
    return (
      <AppShell>
        <p className="px-4 pt-8 text-sm text-muted-foreground">Loading session…</p>
      </AppShell>
    );
  }

  if (session === null) {
    return (
      <AppShell>
        <div className="px-4 pt-10 max-w-md mx-auto text-center space-y-4">
          <Dumbbell className="w-10 h-10 mx-auto text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">There is no active session.</p>
          <Link href="/workouts/training" className="inline-flex h-11 px-5 items-center rounded-full liquid-pill-primary text-sm font-semibold">
            Go to training
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="flex flex-col gap-3.5 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-8 max-w-3xl w-full mx-auto">
        <header className="flex items-center justify-between gap-2">
          <Link
            href="/workouts/training"
            className="touch-target inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full liquid-pill-glass text-xs font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Training
          </Link>
          <button
            type="button"
            onClick={() => setFinishOpen(true)}
            className="h-10 px-5 rounded-full liquid-pill-primary text-sm font-semibold"
          >
            Finish
          </button>
        </header>

        <div>
          <div className="flex items-center gap-2">
            <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight text-foreground">{sessionTitle(session)}</h1>
            <button type="button" aria-label="Rename workout" onClick={() => {
              setTitleError("");
              setTitleDraft(session.title ?? "");
            }} className="touch-target shrink-0 rounded-full p-2 text-muted-foreground hover:bg-surface-sub hover:text-foreground">
              <Pencil className="size-4" aria-hidden="true" />
            </button>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
            {formatShortDateEs(session.date)} · {elapsed} · {completed.length} sets ·{" "}
            {Math.round(computeVolumeKg(completed)).toLocaleString("en-US")} kg volume
          </p>
        </div>

        {orderedExercises.length === 0 && activities.length === 0 && (
          <p className="bg-surface-sub/50 rounded-2xl p-5 text-center text-sm text-muted-foreground">
            Add your first exercise to build this workout.
          </p>
        )}

        {orderedExercises.map((ex, idx) => (
          <SessionExerciseCard
            key={ex.id}
            sessionId={session.id}
            exercise={{ ...ex, exerciseName: exerciseName(ex) }}
            sets={setsByExercise.get(ex.id) ?? []}
            previousSets={previousByExercise?.[ex.exerciseId] ?? []}
            isFirst={idx === 0}
            isLast={idx === orderedExercises.length - 1}
          />
        ))}

        {activities.length > 0 && (
          <section aria-label="Logged activities" className="space-y-2">
            <h2 className="text-sm font-semibold">Logged activities{activityCalories !== undefined ? ` · ${activityCalories.toLocaleString()} kcal` : ""}</h2>
            {activities.map((activity) => (
              <div key={activity.id} className="flex items-center gap-2 rounded-2xl border border-border/50 bg-card p-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold">{activity.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {[activity.kind === "strength" ? `${activity.sets} × ${activity.reps}` : "Cardio",
                      activity.durationMinutes !== undefined ? `${activity.durationMinutes} min` : null,
                      activity.calories !== undefined ? `${activity.calories} kcal` : null].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <button type="button" aria-label={`Edit ${activity.name}`} onClick={() => setActivityEditor(activity)} className="touch-target px-2 text-xs font-semibold">Edit</button>
                <button type="button" aria-label={`Remove ${activity.name}`} onClick={async () => {
                  setActivityError("");
                  try { await removeSessionActivity(session.id, activity.id); }
                  catch { setActivityError("Could not remove this activity."); }
                }} className="touch-target px-2 text-muted-foreground hover:text-destructive"><Trash2 className="size-4" aria-hidden="true" /></button>
              </div>
            ))}
          </section>
        )}
        {activityError && <p role="alert" className="text-sm text-destructive">{activityError}</p>}

        <button
          type="button"
          onClick={() => setActivityEditor("new")}
          className="h-12 rounded-full liquid-pill-glass text-sm font-semibold flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Add exercise
        </button>
        <button type="button" onClick={() => setPickerOpen(true)} className="self-center touch-target px-3 text-xs font-semibold text-muted-foreground">
          Add exercise with live set tracking
        </button>

        <label className="block space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Session notes
          </span>
          <DraftTextarea
            value={session.notes ?? ""}
            onCommit={(v) => updateSessionNotes(session.id, v)}
            rows={3}
            placeholder="How you felt, sleep, aches…"
            className="w-full rounded-2xl bg-card border border-border/50 p-3 text-base sm:text-sm"
          />
        </label>

        <button
          type="button"
          onClick={() => setDiscardOpen(true)}
          className="self-center inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive py-2"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Discard session
        </button>
      </div>

      <BottomSheet open={titleDraft !== null} onClose={() => { if (!titleSaving) setTitleDraft(null); }} title="Rename workout">
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          if (titleDraft === null || titleSaving) return;
          setTitleSaving(true);
          setTitleError("");
          try {
            await renameSession(session.id, titleDraft);
            setTitleDraft(null);
          } catch {
            setTitleError("Could not save the workout name. Try again.");
          } finally {
            setTitleSaving(false);
          }
        }}>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>Workout name</span>
            <input value={titleDraft ?? ""} maxLength={80} onChange={(event) => setTitleDraft(event.target.value)}
              placeholder={automaticSessionTitle(session)} className="block w-full rounded-2xl border border-border/50 bg-card p-3 text-base sm:text-sm" />
          </label>
          <p className="text-xs text-muted-foreground">Leave blank to name the workout automatically from your logged activities.</p>
          {titleError && <p role="alert" className="text-sm text-destructive">{titleError}</p>}
          <button type="submit" disabled={titleSaving} className="h-12 w-full rounded-full liquid-pill-primary text-sm font-semibold disabled:opacity-50">Save name</button>
        </form>
      </BottomSheet>

      <BottomSheet open={activityEditor !== null} onClose={() => setActivityEditor(null)} title={activityEditor === "new" ? "Add exercise" : "Edit exercise"}>
        {activityEditor && <WorkoutForm
          key={activityEditor === "new" ? "new" : activityEditor.id}
          date={session.date}
          editing={activityEditor === "new" ? null : activityEditor}
          submitLabel={activityEditor === "new" ? "Add to session" : "Save changes"}
          onCancel={() => setActivityEditor(null)}
          onSave={async (activity) => {
            await saveSessionActivity(session.id, activity);
            setActivityEditor(null);
          }}
        />}
      </BottomSheet>

      <ExercisePickerSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(picked) => {
          void addExerciseToSession(session.id, picked);
          setPickerOpen(false);
        }}
      />

      <BottomSheet
        open={finishOpen}
        onClose={() => setFinishOpen(false)}
        title="Finish this session?"
        subtitle={`${completed.length} sets completed`}
        footer={
          <button
            type="button"
            onClick={async () => {
              triggerHaptic(20);
              stopRest();
              const result = await finishSession(session.id);
              setFinishOpen(false);
              setSummary({ ...result, title: sessionTitle(session) });
            }}
            className="w-full h-12 rounded-full liquid-pill-primary text-sm font-semibold"
          >
            Save and finish
          </button>
        }
      >
        <p className="text-sm text-muted-foreground">
          {pending > 0
            ? `${pending} sets are not marked complete and will be discarded. Only completed sets count.`
            : "All sets are marked complete. Nice work!"}
        </p>
      </BottomSheet>

      <BottomSheet
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="Discard this session?"
        subtitle="This session, its exercises, and its logged activities will be deleted."
        footer={
          <button
            type="button"
            onClick={async () => {
              stopRest();
              await deleteSession(session.id);
              setDiscardOpen(false);
              router.push("/workouts/training");
            }}
            className="w-full h-12 rounded-full bg-destructive text-white text-sm font-semibold"
          >
            Discard permanently
          </button>
        }
      >
        <p className="text-sm text-muted-foreground">This action cannot be undone.</p>
      </BottomSheet>
    </AppShell>
  );
}
