"use client";

import { useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import type { ManualWorkout } from "@/lib/workouts/model";
import type { useWorkouts } from "./use-workouts";
import { WorkoutForm } from "./workout-form";

interface WorkoutActivityLogProps {
  state: ReturnType<typeof useWorkouts>;
  editor: ManualWorkout | "new" | null;
  setEditor: (editor: ManualWorkout | "new" | null) => void;
  onSaved?: () => void;
}

export function WorkoutActivityLog({ state, editor, setEditor, onSaved }: WorkoutActivityLogProps) {
  const { garminConnected, loading, busy, error, save, importGarmin, setError } = state;
  const [syncMessage, setSyncMessage] = useState("");

  const syncGarmin = async () => {
    setSyncMessage("");
    const imported = await importGarmin();
    if (imported != null) setSyncMessage(imported === 0 ? "No new Garmin workouts." : `Imported ${imported} Garmin ${imported === 1 ? "workout" : "workouts"}.`);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setEditor("new")} className="touch-target inline-flex items-center gap-2 px-4 min-h-[44px] rounded-full liquid-pill-primary text-xs font-semibold">
          <Plus className="w-4 h-4" aria-hidden="true" /> Log a workout
        </button>
        <button type="button" onClick={() => void syncGarmin()} disabled={busy || loading} className="touch-target inline-flex items-center gap-2 px-4 min-h-[44px] rounded-full liquid-pill-glass text-xs font-semibold disabled:opacity-50">
          <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />{busy ? "Syncing…" : garminConnected ? "Sync Garmin" : "Import Garmin"}
        </button>
      </div>
      {(error || syncMessage) && (
        <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
          {error || syncMessage}{error && <button type="button" onClick={() => setError("")} className="ml-2 underline">Dismiss</button>}
        </p>
      )}
      <BottomSheet open={editor !== null} onClose={() => setEditor(null)} title={editor === "new" ? "Log workout" : "Edit workout"}>
        {editor && <WorkoutForm
          key={editor === "new" ? "new-workout" : editor.id}
          editing={editor === "new" ? null : editor}
          onCancel={() => setEditor(null)}
          onSave={async entry => { await save(entry); setEditor(null); onSaved?.(); }}
        />}
      </BottomSheet>
    </>
  );
}
