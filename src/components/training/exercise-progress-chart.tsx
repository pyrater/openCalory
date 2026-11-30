"use client";

import React, { useMemo } from "react";
import { PAD, VB_H, VB_W, linePoints, niceRange, scale, useScrub } from "@/components/trends/chart-utils";
import { formatShortDateEs } from "@/lib/training/weekdays";
import type { ExerciseSessionPoint } from "@/lib/training/records";

export type ProgressMetric = "bestE1rm" | "topWeight" | "volume";

export const METRIC_LABELS: Record<ProgressMetric, { label: string; unit: string }> = {
  bestE1rm: { label: "1RM estimado", unit: "kg" },
  topWeight: { label: "Heaviest weight", unit: "kg" },
  volume: { label: "Volume", unit: "kg" },
};

function dayNumber(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 : 0;
}

function fmt(n: number): string {
  return Math.round(n * 10) / 10 === Math.round(n)
    ? Math.round(n).toLocaleString("es-ES")
    : (Math.round(n * 10) / 10).toLocaleString("es-ES");
}

export function ExerciseProgressChart({
  points,
  metric,
}: {
  points: ExerciseSessionPoint[];
  metric: ProgressMetric;
}) {
  const clean = useMemo(() => points.filter((p) => p[metric] > 0), [points, metric]);
  const geo = useMemo(() => {
    const ys = clean.map((p) => p[metric]);
    const [y0, y1] = niceRange(ys, 0.15);
    const d0 = clean.length ? dayNumber(clean[0].date) : 0;
    const d1 = clean.length ? dayNumber(clean[clean.length - 1].date) : 0;
    const xs = clean.map((p, i) =>
      clean.length === 1
        ? (PAD.l + VB_W - PAD.r) / 2
        : d1 === d0
          ? scale(i, 0, clean.length - 1, PAD.l, VB_W - PAD.r)
          : scale(dayNumber(p.date), d0, d1, PAD.l, VB_W - PAD.r)
    );
    const y = (v: number) => scale(v, y0, y1, VB_H - PAD.b, PAD.t);
    return { y0, y1, xs, y };
  }, [clean, metric]);
  const scrub = useScrub(geo.xs);

  if (clean.length === 0) {
    return (
      <div className="min-h-[150px] rounded-xl bg-surface-sub/40 border border-dashed border-border/60 p-5 flex items-center justify-center text-center text-sm text-muted-foreground">
        No sets recorded for this exercise yet.
      </div>
    );
  }

  const pts: Array<[number, number]> = clean.map((p, i) => [geo.xs[i], geo.y(p[metric])]);
  const active = scrub.active !== null ? clean[scrub.active] : clean[clean.length - 1];
  const ticks = [geo.y0, (geo.y0 + geo.y1) / 2, geo.y1];
  const { label, unit } = METRIC_LABELS[metric];

  return (
    <div className="tabular-nums" data-testid="exercise-progress-chart">
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <span className="text-2xl font-bold text-foreground">
          {fmt(active[metric])} <span className="text-xs font-normal text-muted-foreground">{unit}</span>
        </span>
        <span className="text-xs text-muted-foreground">{formatShortDateEs(active.date)}</span>
      </div>
      <svg
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        style={{ width: "100%", height: "auto", touchAction: "pan-y" }}
        role="img"
        aria-label={`${label}: ${clean.length} sesiones, última ${fmt(clean[clean.length - 1][metric])} ${unit}`}
        onPointerMove={scrub.onPointerMove}
        onPointerDown={scrub.onPointerMove}
        onPointerLeave={scrub.onPointerLeave}
      >
        {ticks.map((t, i) => {
          const y = geo.y(t);
          return (
            <g key={i}>
              <line x1={PAD.l} x2={VB_W - PAD.r} y1={y} y2={y} stroke="var(--border-hairline)" strokeWidth={1} />
              <text x={PAD.l - 4} y={y + 3} textAnchor="end" fontSize={8} fill="var(--neutral-over)">
                {Math.round(t)}
              </text>
            </g>
          );
        })}
        {clean.length > 1 && (
          <polyline
            points={linePoints(pts)}
            fill="none"
            stroke="var(--macro-calories)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {pts.map(([x, y], i) => (
          <circle key={clean[i].sessionId} cx={x} cy={y} r={i === scrub.active ? 4 : 2.5} fill="var(--macro-calories)" />
        ))}
        {scrub.active !== null && (
          <line
            x1={geo.xs[scrub.active]}
            x2={geo.xs[scrub.active]}
            y1={PAD.t}
            y2={VB_H - PAD.b}
            stroke="var(--border-focus)"
            strokeWidth={1}
            pointerEvents="none"
          />
        )}
      </svg>
      <div
        tabIndex={0}
        onKeyDown={scrub.onKeyDown}
        onBlur={scrub.onBlur}
        className="sr-only focus:not-sr-only focus:mt-1 focus:text-xs focus:text-muted-foreground"
      >
        Usa las flechas izquierda y derecha para recorrer las sesiones.
      </div>
    </div>
  );
}
