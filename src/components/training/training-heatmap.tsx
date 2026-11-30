"use client";

import React, { useEffect, useMemo, useState } from "react";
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
import { formatShortDateEs, WEEKDAY_ORDER, WEEKDAY_SHORT } from "@/lib/training/weekdays";
import { getTodayIsoDate } from "@/stores/logger-store";
import { triggerHaptic } from "@/lib/motion";

const MONTH_FORMAT = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });

const LEVEL_COLOR: Record<ActivityLevel, string> = {
  0: "var(--surface-sub)",
  1: "color-mix(in srgb, var(--brand) 32%, var(--surface-sub))",
  2: "color-mix(in srgb, var(--brand) 55%, var(--surface-sub))",
  3: "color-mix(in srgb, var(--brand) 78%, var(--surface-sub))",
  4: "var(--brand)",
};

const CELL = "flex min-w-0 items-center justify-center h-5 rounded text-[10px] sm:text-xs tabular-nums";

export function TrainingHeatmap() {
  const [today, setToday] = useState(getTodayIsoDate);
  const [selected, setSelected] = useState<string | null>(null);
  const year = today.slice(0, 4);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      clearTimeout(timer);
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(refresh, midnight.getTime() - now.getTime());
    };
    const refresh = () => { setToday(getTodayIsoDate()); schedule(); };
    schedule();
    document.addEventListener("visibilitychange", refresh);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", refresh); };
  }, []);

  const activity = useLiveQuery(async () => {
    const [sessions, sets] = await Promise.all([db.workoutSessions.toArray(), db.workoutSets.toArray()]);
    return buildDailyActivity(sessions, sets);
  }, []);

  const grid = useMemo(() => buildYearGrid(today), [today]);
  const stats = useMemo(() => computeActivityStats(activity ?? new Map(), today), [activity, today]);

  if (!activity) return null;
  const detail = selected?.startsWith(`${year}-`) ? activity.get(selected) : undefined;

  return (
    <section className="bg-card border border-border rounded-2xl p-4 space-y-3" aria-label="Training calendar" data-testid="training-heatmap">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-foreground">{year} training calendar</h2>
          <p className="text-xs text-muted-foreground">
            {stats.daysTrained} {stats.daysTrained === 1 ? "training day" : "training days"} in {year}
          </p>
          <p className="mt-1 text-xs font-semibold text-foreground">Today · {formatShortDateEs(today)}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-brand-soft text-brand text-xs font-bold shrink-0">
          <Flame className="w-3.5 h-3.5" aria-hidden="true" />
          {stats.currentWeekStreak} {stats.currentWeekStreak === 1 ? "week" : "weeks"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
        {grid.map((month, index) => (
          <div key={index} className="min-w-0 rounded-xl border border-border/60 p-1.5 sm:p-2">
            <h3 className="mb-1 text-xs font-semibold text-foreground">
              {MONTH_FORMAT.format(Date.UTC(Number(year), index, 1))}
            </h3>
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {WEEKDAY_ORDER.map((weekday) => (
                <span key={weekday} aria-hidden="true" className="text-[9px] text-muted-foreground">{WEEKDAY_SHORT[weekday].short.slice(0, 2)}</span>
              ))}
              {month.flat().map((date, position) => {
                if (!date) return <span key={position} aria-hidden="true" />;
                const day = date <= today ? activity.get(date) : undefined;
                const level = activityLevel(day?.sets ?? 0);
                const isToday = date === today;
                const label = `${formatShortDateEs(date)}${isToday ? " (Today)" : ""}`;
                const appearance = isToday ? "font-bold ring-2 ring-inset ring-foreground" : date === selected ? "ring-1 ring-inset ring-foreground" : "";
                const background = { background: LEVEL_COLOR[level] };
                const number = Number(date.slice(8));
                if (!day) return (
                  <time key={position} dateTime={date} aria-current={isToday ? "date" : undefined} title={label}
                    className={`${CELL} ${appearance} ${isToday ? "text-foreground" : "text-muted-foreground"}`} style={background}>
                    {number}
                  </time>
                );
                return (
                  <button key={position} type="button" data-level={level}
                    aria-label={`${label}: ${day.sets} ${day.sets === 1 ? "set" : "sets"}`}
                    aria-pressed={selected === date}
                    onClick={() => { triggerHaptic(6); setSelected(selected === date ? null : date); }}
                    className={`${CELL} ${appearance} font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-offset-1`}
                    style={background}>
                    <time dateTime={date} aria-current={isToday ? "date" : undefined}>{number}</time>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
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
          <strong>{formatShortDateEs(detail.date)}</strong> · {detail.routines.join(", ")} · {detail.sets} sets ·{" "}
          {Math.round(detail.volumeKg).toLocaleString("en-US")} kg
        </p>
      ) : (
        stats.daysTrained === 0 && (
          <p className="text-xs text-muted-foreground">Finish your first session to fill in your first square.</p>
        )
      )}
    </section>
  );
}
