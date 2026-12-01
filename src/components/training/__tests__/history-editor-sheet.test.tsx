import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { trainingDb as db } from "@/lib/training/training-db";
import { deleteSession, finishSession, getActiveSession, saveSessionActivity, startSession } from "@/lib/training/repo";
import { HistoryEditorSheet } from "../history-editor-sheet";

it("adds, edits and removes activities in one completed workout without touching the active session", async () => {
  const session = await startSession({ date: "2026-10-04" });
  const activity = { id: "run", date: session.date, source: "manual", kind: "cardio", name: "Trail run", durationMinutes: 20 } as const;
  await saveSessionActivity(session.id, activity);
  await saveSessionActivity(session.id, { ...activity, id: "walk", name: "Evening stroll" });
  await finishSession(session.id, session.startedAt + 1000);
  const completed = (await db.workoutSessions.get(session.id))!;
  const active = await startSession();
  const editor = { session: completed, sets: [] };
  const view = render(<HistoryEditorSheet editor={editor} onClose={() => view.rerender(<HistoryEditorSheet editor={null} onClose={() => {}} />)} />);
  const sheet = within(screen.getByRole("dialog", { name: "Edit workout" }));
  try {
    fireEvent.click(sheet.getByRole("button", { name: "Remove Evening stroll" }));
    fireEvent.click(sheet.getByRole("button", { name: "Cancel" }));
    expect(await db.workoutSessions.get(session.id)).toEqual(completed);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    view.rerender(<HistoryEditorSheet editor={editor} onClose={() => view.rerender(<HistoryEditorSheet editor={null} onClose={() => {}} />)} />);
    const reopened = within(screen.getByRole("dialog", { name: "Edit workout" }));
    fireEvent.change(reopened.getByLabelText("Workout name"), { target: { value: "October workout" } });
    fireEvent.change(reopened.getByLabelText("Date"), { target: { value: "2026-10-03" } });
    fireEvent.click(reopened.getByRole("button", { name: "Edit Trail run" }));
    fireEvent.change(reopened.getByLabelText("Duration (minutes)"), { target: { value: "35" } });
    fireEvent.click(reopened.getByRole("button", { name: "Apply activity changes" }));
    await reopened.findByText(/35 min/);
    fireEvent.click(reopened.getByRole("button", { name: "Remove Evening stroll" }));
    fireEvent.click(reopened.getByRole("button", { name: "Add activity" }));
    fireEvent.change(reopened.getByLabelText("Activity / exercise"), { target: { value: "Walking, brisk (3.5–3.9 mph)" } });
    fireEvent.change(reopened.getByLabelText("Duration (minutes)"), { target: { value: "12" } });
    fireEvent.click(reopened.getByRole("button", { name: "Add to workout" }));
    await reopened.findByText(/12 min/);
    expect(await db.workoutSessions.get(session.id)).toEqual(completed);
    fireEvent.click(reopened.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await db.workoutSessions.get(session.id)).toMatchObject({
      id: completed.id, status: "completed", startedAt: completed.startedAt, finishedAt: completed.finishedAt,
      date: "2026-10-03", title: "October workout", activities: [
        { id: "run", date: "2026-10-03", durationMinutes: 35 },
        { name: "Walking, brisk (3.5–3.9 mph)", date: "2026-10-03", durationMinutes: 12 },
      ],
    });
    expect(await getActiveSession()).toEqual(active);
  } finally {
    await deleteSession(session.id);
    await deleteSession(active.id);
  }
});
