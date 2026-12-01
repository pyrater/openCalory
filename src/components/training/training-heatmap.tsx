"use client";

import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Flame } from "lucide-react";
import { trainingDb as db } from "@/lib/training/training-db";
import {
  activityLevel,
  buildDailyActivity,
  buildYearGrid,
  computeActivityStats,
  type ActivityLevel,
} from "@/lib/training/activity";
import { formatShortDateEs } from "@/lib/training/weekdays";
import { getTodayIsoDate } from "@/stores/logger-store";
import { triggerHaptic } from "@/lib/motion";
import type { Workout } from "@/lib/workouts/model";
import type { WorkoutSession } from "@/types/training";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const LEVEL_COLOR: Record<ActivityLevel, string> = {
  0: "var(--surface-sub)",
  1: "color-mix(in srgb, var(--primary) 55%, var(--surface-sub))",
  2: "color-mix(in srgb, var(--primary) 70%, var(--surface-sub))",
  3: "color-mix(in srgb, var(--primary) 85%, var(--surface-sub))",
  4: "var(--primary)",
};

const CELL = "size-(--heat-cell) rounded-[min(3px,calc(var(--heat-cell)/4))]";

/** One square per training day; recorded strength sets raise the intensity. */
export function TrainingHeatmap({ sessions, workouts }: {
  sessions: readonly WorkoutSession[] | undefined;
  workouts: readonly Workout[];
}) {
  const today = getTodayIsoDate();
  const [selected, setSelected] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const sets = useLiveQuery(() => db.workoutSets.toArray(), []);
  const activity = useMemo(() => sessions && sets && buildDailyActivity(sessions, sets, workouts), [sessions, sets, workouts]);

  const grid = useMemo(() => buildYearGrid(today), [today]);
  const stats = useMemo(() => computeActivityStats(activity ?? new Map(), today), [activity, today]);

  // Arranca mostrando las weeks más recientes.
  const ready = activity !== undefined;
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [ready]);

  if (!activity) return null;
  const detail = selected ? activity.get(selected) : undefined;

  return (
    <section className="bg-card border border-border rounded-2xl p-4 space-y-3" aria-label="Training calendar" data-testid="training-heatmap">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-foreground">Consistency</h2>
          <p className="text-xs text-muted-foreground">
            {stats.daysTrained} {stats.daysTrained === 1 ? "training day" : "training days"} in the last year
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-primary/10 text-primary text-xs font-bold shrink-0">
          <Flame className="w-3.5 h-3.5" aria-hidden="true" />
          {stats.currentWeekStreak} {stats.currentWeekStreak === 1 ? "week" : "weeks"}
        </span>
      </div>

      <div className="@container">
      <div className="flex gap-1.5 [--heat-gap:clamp(2px,0.3cqw,4px)] [--heat-cell:max(7px,calc((100cqw_-_24px_-_(var(--weeks)_-_1)*var(--heat-gap))/var(--weeks)))]" style={{ '--weeks': grid.length } as React.CSSProperties}>
        <div className="flex w-4 shrink-0 flex-col gap-(--heat-gap) pt-[calc(16px+var(--heat-gap))] text-[9px] leading-none text-muted-foreground" aria-hidden="true">
          {["M", "", "W", "", "F", "", "S"].map((label, i) => (
            <span key={i} className="flex h-(--heat-cell) items-center">{label}</span>
          ))}
        </div>
        <div ref={scrollRef} className="flex-1 min-w-0 overflow-x-auto no-scrollbar">
          <div className="flex w-max gap-(--heat-gap) p-px">
            {grid.map((week, w) => {
              const monday = week[0] as string;
              const month = Number(monday.slice(5, 7)) - 1;
              const previousMonth = w > 0 ? Number((grid[w - 1][0] as string).slice(5, 7)) - 1 : -1;
              return (
                <div key={monday} className="flex flex-col gap-(--heat-gap)">
                  <span className="h-[15px] w-(--heat-cell) text-[9px] leading-[15px] text-muted-foreground whitespace-nowrap overflow-visible" aria-hidden="true">
                    {month !== previousMonth && w < grid.length - 1 ? MONTHS[month] : ""}
                  </span>
                  {week.map((date, d) => {
                    if (!date) return <span key={d} className={CELL} aria-hidden="true" />;
                    const day = activity.get(date);
                    const level = activityLevel(day ? Math.max(1, day.sets) : 0);
                    const outline = date === today ? "ring-1 ring-foreground/60" : date === selected ? "ring-1 ring-foreground" : "";
                    if (!day) {
                      return <span key={d} className={`${CELL} ${outline}`} style={{ background: LEVEL_COLOR[0] }} aria-hidden="true" />;
                    }
                    return (
                      <button
                        key={d}
                        type="button"
                        data-level={level}
                        aria-label={`${formatShortDateEs(date)}: ${day.sets ? `${day.sets} ${day.sets === 1 ? "set" : "sets"}` : "Workout logged"}`}
                        aria-pressed={selected === date}
                        onClick={() => {
                          triggerHaptic(6);
                          setSelected(selected === date ? null : date);
                        }}
                        className={`${CELL} ${outline} block p-0`}
                        style={{ background: LEVEL_COLOR[level] }}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="tabular-nums">
        This week: {stats.thisWeek} · Best streak: {stats.bestWeekStreak} weeks
        </span>
        <span className="flex items-center gap-1" aria-hidden="true">
          Less
          {([0, 1, 2, 3, 4] as const).map((l) => (
            <span key={l} className="w-2.5 h-2.5 rounded-[2px]" style={{ background: LEVEL_COLOR[l] }} />
          ))}
          More
        </span>
      </div>

      {detail ? (
        <p className="text-xs text-foreground bg-surface-sub rounded-xl px-3 py-2" aria-live="polite">
          <strong>{formatShortDateEs(detail.date)}</strong> · {detail.routines.join(", ")}
          {detail.sets > 0 && ` · ${detail.sets} ${detail.sets === 1 ? "set" : "sets"}`}
          {detail.volumeKg > 0 && ` · ${Math.round(detail.volumeKg).toLocaleString("en-US")} kg`}
        </p>
      ) : (
        stats.daysTrained === 0 && (
          <p className="text-xs text-muted-foreground">Log a workout or finish a session to fill your first square.</p>
        )
      )}
    </section>
  );
}
