"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { Dumbbell } from "lucide-react";
import { trainingDb as db } from "@/lib/training/training-db";
import { startSession } from "@/lib/training/repo";
import { getWeekdayKey } from "@/lib/nutrition/goals";
import { getTodayIsoDate } from "@/stores/logger-store";
import { useRestTimerStore } from "@/stores/rest-timer-store";

/** Self-contained home entry point; safe for the dashboard parent to place directly. */
export function TrainingTodayCard() {
  const router = useRouter();
  const today = getTodayIsoDate();
  const active = useLiveQuery(() => db.workoutSessions.where("status").equals("active").first(), []);
  const routines = useLiveQuery(() => db.workoutRoutines.toArray(), []);
  const todayRoutines = (routines ?? []).filter((routine) => !routine.archived && routine.weekdays.includes(getWeekdayKey(today)));
  const endsAt = useRestTimerStore((state) => state.endsAt);
  const [now, setNow] = useState(0);
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, []);
  const timer = endsAt && now ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 0;
  const startToday = async () => {
    if (starting || todayRoutines.length !== 1) return;
    setStarting(true);
    try {
      await startSession({ routineId: todayRoutines[0].id, date: today });
      router.push("/workouts/training/session");
    } finally { setStarting(false); }
  };
  const copy = active
    ? `Session in progress${timer ? ` · Rest ${Math.floor(timer / 60)}:${String(timer % 60).padStart(2, "0")}` : ""}`
    : todayRoutines.length === 0 ? "Rest day · No routine scheduled today"
      : todayRoutines.length === 1 ? `Today · ${todayRoutines[0].name}` : `${todayRoutines.length} routines scheduled today`;
  return <section className="rounded-2xl border border-border/60 bg-card p-4" aria-label="Strength training today">
    <div className="flex items-center gap-3">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand"><Dumbbell className="h-5 w-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1"><h2 className="text-sm font-bold">Strength training</h2><p className="text-xs text-muted-foreground">{copy}</p></div>
      {active ? <Link className="touch-target rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background" href="/workouts/training/session">Resume</Link>
        : todayRoutines.length === 1 ? <button type="button" disabled={starting} onClick={() => void startToday()} className="touch-target rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background disabled:opacity-50">{starting ? "Starting…" : "Start routine"}</button>
          : <Link className="touch-target rounded-full bg-foreground px-4 py-2 text-xs font-semibold text-background" href="/workouts/training">{todayRoutines.length > 1 ? "Choose" : "Open"}</Link>}
    </div>
  </section>;
}
