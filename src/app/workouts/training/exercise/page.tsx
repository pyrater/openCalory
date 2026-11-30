"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Trophy } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ExerciseProgressChart, type ProgressMetric } from "@/components/training/exercise-progress-chart";
import { formatKg, formatSetShort } from "@/components/training/session-exercise-card";
import { db } from "@/lib/training/training-db";
import { getExerciseSets } from "@/lib/training/repo";
import { buildExerciseTimeline, computeExerciseRecords } from "@/lib/training/records";
import { displayExerciseName, loadExerciseCatalog, translateMuscle, type ExerciseCatalog } from "@/lib/training/catalog";
import { formatShortDateEs } from "@/lib/training/weekdays";
import { triggerHaptic } from "@/lib/motion";

function RecordTile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="bg-card border border-border/50 rounded-2xl p-3 min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">{label}</p>
      <p className="text-lg font-bold text-foreground tabular-nums mt-0.5">{value}</p>
      {detail && <p className="text-[11px] text-muted-foreground truncate">{detail}</p>}
    </div>
  );
}

function ExerciseDetail() {
  const params = useSearchParams();
  const exerciseId = params?.get("id") ?? "";
  const [metric, setMetric] = useState<ProgressMetric>("bestE1rm");
  const [catalog, setCatalog] = useState<ExerciseCatalog | null>(null);

  useEffect(() => {
    loadExerciseCatalog().then(setCatalog).catch(() => setCatalog(null));
  }, []);

  const sets = useLiveQuery(() => (exerciseId ? getExerciseSets(exerciseId) : Promise.resolve([])), [exerciseId]);
  const custom = useLiveQuery(() => (exerciseId ? db.customExercises.get(exerciseId) : undefined), [exerciseId]);
  const sessionName = useLiveQuery(async () => {
    const sessions = await db.workoutSessions.toArray();
    for (const s of sessions) {
      const ex = s.exercises.find((e) => e.exerciseId === exerciseId);
      if (ex) return ex.exerciseName;
    }
    return null;
  }, [exerciseId]);

  const definition = custom ?? catalog?.exercises.find((e) => e.id === exerciseId) ?? null;
  const name = definition ? displayExerciseName(definition) : sessionName ?? "Exercise";
  const timeline = useMemo(() => buildExerciseTimeline(sets ?? []), [sets]);
  const records = useMemo(() => computeExerciseRecords(sets ?? []), [sets]);

  return (
    <div className="flex flex-col gap-4 px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-8 max-w-3xl w-full mx-auto">
      <Link
        href="/workouts/training?tab=progress"
        className="self-start touch-target inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full liquid-pill-glass text-xs font-semibold"
      >
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Progreso
      </Link>
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{name}</h1>
        {definition && (
          <p className="text-xs text-muted-foreground mt-0.5">
            {definition.primaryMuscles.map((m) => translateMuscle(m, catalog)).join(", ")}
            {definition.nameEs && definition.nameEs !== definition.name ? ` · ${definition.name}` : ""}
          </p>
        )}
      </header>

      <section className="grid grid-cols-2 gap-2.5" aria-label="Personal records">
        <RecordTile
          label="1RM estimado"
          value={records.bestE1rm ? `${formatKg(records.bestE1rm.value)} kg` : "—"}
          detail={records.bestE1rm ? `${formatSetShort(records.bestE1rm.set)} · ${formatShortDateEs(records.bestE1rm.set.date)}` : undefined}
        />
        <RecordTile
          label="Heaviest weight"
          value={records.heaviest ? `${formatKg(records.heaviest.value)} kg` : "—"}
          detail={records.heaviest ? `${formatSetShort(records.heaviest.set)} · ${formatShortDateEs(records.heaviest.set.date)}` : undefined}
        />
        <RecordTile
          label="Best set"
          value={records.bestSetVolume ? `${Math.round(records.bestSetVolume.value).toLocaleString("es-ES")} kg` : "—"}
          detail={records.bestSetVolume ? formatSetShort(records.bestSetVolume.set) : undefined}
        />
        <RecordTile
          label="Best session"
          value={records.bestSessionVolume ? `${Math.round(records.bestSessionVolume.value).toLocaleString("es-ES")} kg` : "—"}
          detail={`${records.totalSessions} ${records.totalSessions === 1 ? "session" : "sessions"} · ${records.totalSets} ${records.totalSets === 1 ? "set" : "sets"}`}
        />
      </section>

      <section className="bg-card border border-border/50 rounded-2xl p-4 space-y-3">
        <SegmentedControl<ProgressMetric>
          ariaLabel="Chart metric"
          value={metric}
          onChange={(m) => {
            triggerHaptic(6);
            setMetric(m);
          }}
          className="w-full bg-surface-sub p-0.5"
          buttonClassName="flex-1 text-xs py-1.5"
          options={[
            { value: "bestE1rm", label: "1RM est." },
            { value: "topWeight", label: "Weight" },
            { value: "volume", label: "Volume" },
          ]}
        />
        <ExerciseProgressChart points={timeline} metric={metric} />
      </section>

      <section className="space-y-2" aria-label="Exercise history">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5" aria-hidden="true" /> History
        </h2>
        {timeline
          .slice()
          .reverse()
          .map((p) => (
            <div key={p.sessionId} className="bg-card border border-border/50 rounded-xl px-3 py-2.5 flex justify-between gap-3">
              <span className="text-xs text-muted-foreground shrink-0 w-20">{formatShortDateEs(p.date)}</span>
              <span className="text-xs text-foreground tabular-nums text-right">
                {p.sets.map((s) => `${formatSetShort(s)}${s.rpe ? ` @${String(s.rpe).replace(".", ",")}` : ""}`).join(" · ")}
              </span>
            </div>
          ))}
      </section>

      {definition?.instructions && definition.instructions.length > 0 && (
        <details className="bg-card border border-border/50 rounded-2xl p-4">
          <summary className="text-sm font-semibold cursor-pointer">Instructions (English)</summary>
          <ol className="list-decimal pl-5 mt-2 space-y-1 text-xs text-muted-foreground">
            {definition.instructions.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

export default function ExercisePage() {
  return (
    <AppShell>
      <Suspense fallback={<p className="px-4 pt-8 text-sm text-muted-foreground">Loading…</p>}>
        <ExerciseDetail />
      </Suspense>
    </AppShell>
  );
}
