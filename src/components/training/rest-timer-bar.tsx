"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Timer, X } from "lucide-react";
import { formatClock, getRemainingMs, useRestTimerStore } from "@/stores/rest-timer-store";
import { SPRING_SNAPPY, isTestEnvironment, triggerHaptic } from "@/lib/motion";

function playBeep() {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    [0, 0.22, 0.44].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.2);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch {
    // audio no disponible
  }
}

/**
 * Barra flotante del descanso. Se muestra en cualquier pantalla mientras haya
 * un descanso en curso. Calcula el tiempo restante desde la hora de fin.
 */
export function RestTimerBar() {
  const endsAt = useRestTimerStore((s) => s.endsAt);
  const durationSec = useRestTimerStore((s) => s.durationSec);
  const label = useRestTimerStore((s) => s.label);
  const addTime = useRestTimerStore((s) => s.addTime);
  const stop = useRestTimerStore((s) => s.stop);
  const [now, setNow] = useState(() => Date.now());
  const [justFinished, setJustFinished] = useState(false);
  const firedRef = useRef<number | null>(null);

  useEffect(() => {
    if (endsAt === null) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt && firedRef.current !== endsAt) {
        firedRef.current = endsAt;
        triggerHaptic(400);
        playBeep();
        setJustFinished(true);
        stop();
        window.setTimeout(() => setJustFinished(false), 3500);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [endsAt, stop]);

  const remainingSec = Math.ceil(getRemainingMs(endsAt, now) / 1000);
  const progress = durationSec > 0 ? Math.min(1, remainingSec / durationSec) : 0;
  const visible = endsAt !== null || justFinished;
  const isTest = isTestEnvironment();

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="rest-timer"
          initial={isTest ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={isTest ? undefined : { opacity: 0, y: 24 }}
          transition={SPRING_SNAPPY}
          role="timer"
          aria-live="polite"
          data-testid="rest-timer"
          className="fixed z-40 left-0 right-0 bottom-[calc(5.4rem+env(safe-area-inset-bottom))] lg:bottom-6 lg:left-[260px] px-4 pointer-events-none"
        >
          <div className="pointer-events-auto max-w-md mx-auto surface-floating-bar bg-surface-card border border-border rounded-full h-14 pl-4 pr-1.5 flex items-center gap-2 overflow-hidden relative">
            <div
              aria-hidden="true"
              className="absolute left-0 top-0 bottom-0 bg-foreground/10 transition-[width] duration-200"
              style={{ width: `${progress * 100}%` }}
            />
            <Timer className="relative w-4 h-4 text-foreground shrink-0" aria-hidden="true" />
            <div className="relative flex-1 min-w-0">
              {justFinished && endsAt === null ? (
                <span className="text-sm font-semibold text-foreground">Rest complete. Ready for the next set?</span>
              ) : (
                <>
                  <span className="text-lg font-bold tabular-nums text-foreground">{formatClock(remainingSec)}</span>
                  {label && <span className="ml-2 text-[11px] text-muted-foreground truncate">{label}</span>}
                </>
              )}
            </div>
            {endsAt !== null && (
              <div className="relative flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => addTime(-15)}
                  className="h-10 px-2.5 rounded-full liquid-pill-glass text-xs font-semibold tabular-nums"
                  aria-label="Subtract 15 seconds"
                >
                  −15
                </button>
                <button
                  type="button"
                  onClick={() => addTime(15)}
                  className="h-10 px-2.5 rounded-full liquid-pill-glass text-xs font-semibold tabular-nums"
                  aria-label="Add 15 seconds"
                >
                  +15
                </button>
                <button
                  type="button"
                  onClick={stop}
                  className="h-10 w-10 rounded-full liquid-pill-glass flex items-center justify-center"
                  aria-label="Skip rest"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
