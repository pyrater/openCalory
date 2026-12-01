"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { CalendarDays, ChevronDown, Dumbbell, Pencil, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { SettingsHeaderLink } from "@/components/shell/settings-header-link";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PageStagger, StaggerItem } from "@/components/motion/motion-primitives";
import { RoutineEditorSheet } from "@/components/training/routine-editor-sheet";
import { HistoryEditorSheet, type HistoryEditor } from "@/components/training/history-editor-sheet";
import { TrainingHeatmap } from "@/components/training/training-heatmap";
import { formatSetShort } from "@/components/training/session-exercise-card";
import { useExerciseNames } from "@/components/training/use-exercise-names";
import { WorkoutActivityLog } from "@/components/workouts/workout-activity-log";
import { useWorkouts } from "@/components/workouts/use-workouts";
import { WorkoutHistory, type HistoryEntry } from "@/components/workouts/workout-history";
import type { ManualWorkout } from "@/lib/workouts/model";
import { db } from "@/lib/training/training-db";
import { sessionTitle } from "@/lib/training/session-title";
import { sessionDurationMinutes } from "@/lib/training/session-duration";
import { computeVolumeKg, createRoutine, deleteSession, startSession } from "@/lib/training/repo";
import { WEEKDAY_ORDER, WEEKDAY_SHORT, formatShortDateEs } from "@/lib/training/weekdays";
import { getWeekdayKey } from "@/lib/nutrition/goals";
import { getTodayIsoDate } from "@/stores/logger-store";
import { triggerHaptic } from "@/lib/motion";
import type { WorkoutRoutine, WorkoutSession, WorkoutSet } from "@/types/training";

type Tab = "today" | "routines" | "history";

const cardClass = "bg-card border border-border/50 rounded-2xl p-4";

export default function TrainingPage() {
  return <Suspense fallback={null}><TrainingDashboard /></Suspense>;
}

function TrainingDashboard() {
  const router = useRouter();
  const params = useSearchParams();
  const requestedTab = params.get("tab");
  const tab: Tab = requestedTab === "history" || requestedTab === "routines" ? requestedTab : "today";
  const setTab = (next: Tab) => {
    if (next === tab) return;
    const query = new URLSearchParams(params);
    if (next === "today") query.delete("tab");
    else query.set("tab", next);
    const search = query.toString();
    window.history.replaceState(null, "", search ? `?${search}` : window.location.pathname);
  };
  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null);
  const [workoutEditor, setWorkoutEditor] = useState<ManualWorkout | "new" | null>(null);
  const [historyEditor, setHistoryEditor] = useState<HistoryEditor | null>(null);
  const workoutState = useWorkouts();
  const [garminMessage, setGarminMessage] = useState("");
  const syncGarmin = async () => {
    setGarminMessage("");
    const imported = await workoutState.importGarmin();
    if (imported != null) setGarminMessage(imported === 0 ? "No new Garmin workouts." : `Imported ${imported} Garmin ${imported === 1 ? "workout" : "workouts"}.`);
  };
  const today = getTodayIsoDate();
  const todayKey = getWeekdayKey(today);

  const routines = useLiveQuery(() => db.workoutRoutines.toArray(), []);
  const exerciseName = useExerciseNames(Boolean(routines?.some((routine) => routine.exercises.length)));
  const activeSession = useLiveQuery(
    () => db.workoutSessions.where("status").equals("active").first().then((s) => s ?? null),
    []
  );
  const history = useLiveQuery(
    () =>
      db.workoutSessions
        .where("status")
        .equals("completed")
        .toArray(),
    []
  );

  const entries = useMemo(() => {
    const rows: HistoryEntry[] = [
      ...(history ?? []).map((session) => ({ session, date: session.date })),
      ...workoutState.workouts.map((workout) => ({ workout, date: workout.date })),
    ];
    return rows.sort((a, b) => b.date.localeCompare(a.date) || (b.session?.startedAt ?? 0) - (a.session?.startedAt ?? 0));
  }, [history, workoutState.workouts]);

  const workoutHistory = (rows: HistoryEntry[]) => (
    <WorkoutHistory entries={rows} renderSession={(session) => <HistoryCard session={session} onEdit={setHistoryEditor} />}
      onEdit={setWorkoutEditor} onDelete={workoutState.remove} />
  );

  const sortedRoutines = useMemo(
    () => (routines ?? []).filter((r) => !r.archived).sort((a, b) => a.name.localeCompare(b.name, "en")),
    [routines]
  );
  const todaysRoutines = sortedRoutines.filter((r) => r.weekdays.includes(todayKey));

  const begin = async (routineId: string | null) => {
    triggerHaptic(14);
    await startSession({ routineId });
    router.push("/workouts/training/session");
  };

  const newRoutine = async () => {
    triggerHaptic(8);
    const r = await createRoutine({ name: "New routine", weekdays: [todayKey] });
    setEditingRoutineId(r.id);
  };

  return (
    <AppShell>
      <PageStagger className="flex flex-col gap-4 sm:gap-5 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-8">
        <StaggerItem>
          <header>
            <div className="flex items-center justify-between gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground leading-tight">Workouts</h1>
              <div className="ml-auto flex shrink-0 items-center gap-2">
                {tab === "history" && (
                  <button
                    type="button"
                    onClick={() => void syncGarmin()}
                    disabled={workoutState.busy || workoutState.loading}
                    className="touch-target tactile-press shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-foreground hover:opacity-90 text-background text-xs font-semibold shadow-xs whitespace-nowrap disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${workoutState.busy ? "animate-spin" : ""}`} aria-hidden="true" />
                    <span>{workoutState.busy ? "Syncing…" : workoutState.garminConnected ? "Sync Garmin" : "Import Garmin"}</span>
                  </button>
                )}
                <SettingsHeaderLink />
              </div>
            </div>
            <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground">Cardio, strength, and Garmin activities</p>
          </header>
        </StaggerItem>


        <StaggerItem>
          <SegmentedControl<Tab>
            role="tablist"
            ariaLabel="Training sections"
            value={tab}
            onChange={(next) => {
              triggerHaptic(6);
              setTab(next);
            }}
            className="w-full bg-card border border-border/50 p-1"
            buttonClassName="flex-1 text-xs py-2"
            options={[
              { value: "today", label: "Today" },
              { value: "routines", label: "Routines" },
              { value: "history", label: "History" },
            ]}
          />
        </StaggerItem>

        {tab === "history" && (workoutState.error || garminMessage) && (
          <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
            {workoutState.error || garminMessage}
            {workoutState.error && <button type="button" onClick={() => workoutState.setError("")} className="ml-2 underline">Dismiss</button>}
          </p>
        )}
        {tab === "history" && (
          <section className="space-y-3" aria-labelledby="workout-history-heading">
            <h2 id="workout-history-heading" className="text-base font-bold">Workout history</h2>
            {entries.length > 0 ? workoutHistory(entries) : (
              <p className="text-sm text-muted-foreground">
                {history === undefined || workoutState.loading ? "Loading workouts…" : "Logged workouts, Garmin activities, and completed sessions will appear here."}
              </p>
            )}
          </section>
        )}
        {tab === "today" && <TrainingHeatmap sessions={history} workouts={workoutState.workouts} />}
        {tab === "today" && (
          <StaggerItem className="space-y-4">
            {activeSession && (
              <Link
                href="/workouts/training/session"
                className="block rounded-2xl p-4 bg-foreground text-background"
                data-testid="resume-session"
              >
                <span className="text-[11px] font-semibold uppercase tracking-wider opacity-70">Session in progress</span>
                <span className="flex items-center justify-between gap-2 mt-1">
                  <span className="text-lg font-bold">{sessionTitle(activeSession)}</span>
                  <span className="inline-flex items-center gap-1 text-sm font-semibold">
                    Resume <Play className="w-4 h-4" aria-hidden="true" />
                  </span>
                </span>
              </Link>
            )}

            <section className={cardClass}>
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Today · {WEEKDAY_SHORT[todayKey].long}
              </h2>
              {todaysRoutines.length === 0 ? (
                <p className="text-sm text-muted-foreground mt-2">
                  No routine scheduled today. Rest or log a workout.
                </p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {todaysRoutines.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-foreground truncate">{r.name}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {r.exercises.map(exerciseName).join(" · ") || "No exercises"}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(activeSession)}
                        onClick={() => void begin(r.id)}
                        className="shrink-0 h-11 px-4 rounded-full liquid-pill-primary text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                      >
                        <Play className="w-4 h-4" aria-hidden="true" /> Start
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                disabled={Boolean(activeSession)}
                onClick={() => void begin(null)}
                className="mt-3 flex w-full h-11 items-center justify-center gap-1.5 rounded-full liquid-pill-glass text-sm font-semibold disabled:opacity-40"
              >
                <Plus className="size-4" aria-hidden="true" /> Log a workout
              </button>
            </section>

            <section className={cardClass} aria-label="Week">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" /> Your week
              </h2>
              <ul className="mt-2 divide-y divide-border/60">
                {WEEKDAY_ORDER.map((day) => {
                  const list = sortedRoutines.filter((r) => r.weekdays.includes(day));
                  return (
                    <li key={day} className={`py-2 flex items-center gap-3 ${day === todayKey ? "font-semibold" : ""}`}>
                      <span className="w-10 text-xs text-muted-foreground">{WEEKDAY_SHORT[day].short}</span>
                      <span className="flex-1 min-w-0 text-sm text-foreground truncate">
                        {list.length > 0 ? list.map((r) => r.name).join(", ") : <span className="text-muted-foreground font-normal">Rest day</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>

            {entries.length > 0 && (
              <section className="space-y-2" aria-labelledby="recent-sessions-heading">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="recent-sessions-heading" className="text-base font-bold">Recent sessions</h2>
                  <button type="button" onClick={() => setTab("history")} className="touch-target text-xs font-semibold underline underline-offset-2">
                    View history
                  </button>
                </div>
                {workoutHistory(entries.slice(0, 3))}
              </section>
            )}
          </StaggerItem>
        )}

        {tab === "routines" && (
          <StaggerItem className="space-y-3">
            <button
              type="button"
              onClick={() => void newRoutine()}
              className="w-full h-12 rounded-full liquid-pill-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> New routine
            </button>
            {sortedRoutines.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-6">
                No routines yet. Create one and assign it to weekdays.
              </p>
            )}
            {sortedRoutines.map((r) => (
              <RoutineCard
                key={r.id}
                routine={r}
                onEdit={() => setEditingRoutineId(r.id)}
                onStart={() => void begin(r.id)}
                canStart={!activeSession}
              />
            ))}
          </StaggerItem>
        )}

      </PageStagger>

      <WorkoutActivityLog state={workoutState} editor={workoutEditor} setEditor={setWorkoutEditor} onSaved={() => setTab("history")} />
      <HistoryEditorSheet editor={historyEditor} onClose={() => setHistoryEditor(null)} />
      <RoutineEditorSheet routineId={editingRoutineId} onClose={() => setEditingRoutineId(null)} />
    </AppShell>
  );
}

function RoutineCard({
  routine,
  onEdit,
  onStart,
  canStart,
}: {
  routine: WorkoutRoutine;
  onEdit: () => void;
  onStart: () => void;
  canStart: boolean;
}) {
  const exerciseName = useExerciseNames(Boolean(routine.exercises.length));
  return (
    <article className={cardClass} data-testid="routine-card">
      <button type="button" onClick={onEdit} className="w-full text-left">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground truncate">{routine.name}</h3>
          <span className="text-[11px] text-muted-foreground shrink-0">{routine.exercises.length} exercises</span>
        </div>
        <div className="flex gap-1 mt-2" aria-label="Days">
          {WEEKDAY_ORDER.map((d) => (
            <span
              key={d}
              className={`w-7 h-7 rounded-lg text-[11px] font-semibold flex items-center justify-center ${
                routine.weekdays.includes(d) ? "bg-foreground text-background" : "bg-surface-sub text-muted-foreground"
              }`}
            >
              {WEEKDAY_SHORT[d].letter}
            </span>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground mt-2 line-clamp-2">
          {routine.exercises.map((e) => `${exerciseName(e)} ${e.sets}×${e.repMin}-${e.repMax}`).join(" · ") ||
            "Tap to add exercises"}
        </p>
      </button>
      <div className="flex gap-2 mt-3">
        <button type="button" onClick={onEdit} className="flex-1 h-10 rounded-full liquid-pill-glass text-xs font-semibold">
          Edit
        </button>
        <button
          type="button"
          onClick={onStart}
          disabled={!canStart || routine.exercises.length === 0}
          className="flex-1 h-10 rounded-full liquid-pill-primary text-xs font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-40"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" /> Start
        </button>
      </div>
    </article>
  );
}

function HistoryCard({ session, onEdit }: { session: WorkoutSession; onEdit: (editor: HistoryEditor) => void }) {
  const [open, setOpen] = useState(false);
  const exerciseName = useExerciseNames(open && Boolean(session.exercises.length));
  const [confirm, setConfirm] = useState(false);
  const sets = useLiveQuery<WorkoutSet[] | null>(
    () => (open ? db.workoutSets.where("sessionId").equals(session.id).toArray() : null),
    [open, session.id]
  );
  const durationMin = sessionDurationMinutes(session);

  return (
    <article className={cardClass} data-testid="history-card">
      <button type="button" onClick={() => { setOpen(!open); setConfirm(false); }} aria-expanded={open} className="w-full flex items-center justify-between gap-2 text-left">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-foreground truncate">{sessionTitle(session)}</h3>
          <p className="text-[11px] text-muted-foreground">
            {formatShortDateEs(session.date)}
            {durationMin !== null ? ` · ${durationMin} min` : ""} · {session.exercises.length + (session.activities?.length ?? 0)} exercises
          </p>
        </div>
        <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="mt-3 space-y-2.5">
          {session.exercises
            .slice()
            .sort((a, b) => a.order - b.order)
            .map((ex) => {
              const exSets = (sets ?? []).filter((s) => s.sessionExerciseId === ex.id).sort((a, b) => a.setIndex - b.setIndex);
              return (
                <div key={ex.id}>
                  <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                    <Dumbbell className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
                    {exerciseName(ex)}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {exSets.length > 0
                      ? exSets.map((s) => `${formatSetShort(s)}${s.rpe ? ` @${s.rpe}` : ""}`).join(" · ")
                      : "No sets"}
                  </p>
                  {ex.notes && <p className="text-xs text-muted-foreground italic">{ex.notes}</p>}
                </div>
              );
            })}
          {session.activities?.map((activity) => (
            <div key={activity.id} className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium break-words">{activity.name}</p>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {[activity.kind === "strength" ? `${activity.sets} × ${activity.reps}` : "Cardio",
                    activity.durationMinutes !== undefined ? `${activity.durationMinutes} min` : null,
                    activity.calories !== undefined ? `${activity.calories} kcal` : null].filter(Boolean).join(" · ")}
                </p>
              </div>
              <button type="button" onClick={() => { setConfirm(false); onEdit({ session, activity }); }}
                aria-label={`Edit exercise: ${activity.name}`} className="inline-flex min-h-11 items-center gap-1 rounded-full liquid-pill-glass px-3 text-xs">
                <Pencil size={14} aria-hidden="true" /> Edit exercise
              </button>
            </div>
          ))}
          {session.notes && <p className="text-xs text-muted-foreground border-t border-border/60 pt-2">📝 {session.notes}</p>}
          <p className="text-xs text-muted-foreground tabular-nums">
            Volume: {Math.round(computeVolumeKg(sets ?? [])).toLocaleString("en-US")} kg
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={session.exercises.length > 0 && !sets}
              onClick={() => { setConfirm(false); onEdit({ session, sets: sets ?? [] }); }}
              className="inline-flex min-h-11 items-center gap-1 rounded-full liquid-pill-glass px-3 text-xs disabled:opacity-50">
              <Pencil size={14} aria-hidden="true" /> Edit workout
            </button>
            {confirm ? (
              <button type="button" onClick={() => void deleteSession(session.id)} className="min-h-11 px-3 rounded-full bg-destructive text-white text-xs font-semibold">
                Confirm delete session
              </button>
            ) : (
              <button type="button" onClick={() => setConfirm(true)} className="inline-flex min-h-11 items-center gap-1 rounded-full liquid-pill-glass px-3 text-xs text-destructive">
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Delete from history
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
