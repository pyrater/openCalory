"use client";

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
  return (
      <BottomSheet open={editor !== null} onClose={() => setEditor(null)} title={editor === "new" ? "Log workout" : "Edit workout"}>
        {editor && <WorkoutForm
          key={editor === "new" ? "new-workout" : editor.id}
          editing={editor === "new" ? null : editor}
          onCancel={() => setEditor(null)}
          onSave={async entry => { await state.save(entry); setEditor(null); onSaved?.(); }}
        />}
      </BottomSheet>
  );
}
