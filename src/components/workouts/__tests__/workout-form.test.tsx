import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db/opencalory-db";
import type { ManualWorkout } from "@/lib/workouts/model";
import { WorkoutForm } from "../workout-form";

vi.mock("@/lib/motion", () => ({ triggerHaptic: vi.fn() }));

beforeEach(async () => {
  localStorage.clear();
  await db.weightLogs.clear();
  await db.userGoals.clear();
});

it("converts an entered two miles to canonical distance and derives speed for MET selection", async () => {
  const onSave = vi.fn(async (workout: ManualWorkout) => { expect(workout.kind).toBe("cardio"); });
  render(<WorkoutForm onSave={onSave} date="2026-10-04" />);
  fireEvent.change(screen.getByLabelText("Activity / exercise"), { target: { value: "Walking, brisk (3.5–3.9 mph)" } });
  fireEvent.change(screen.getByLabelText("Duration (minutes)"), { target: { value: "30" } });
  fireEvent.change(screen.getByLabelText("Distance unit"), { target: { value: "mi" } });
  fireEvent.change(screen.getByLabelText("Distance (mi)"), { target: { value: "2" } });

  expect(screen.getByText("Average speed: 4.00 mph")).toBeVisible();
  const date = screen.getByLabelText("Date");
  expect(date).toBeEnabled();
  expect(date).toHaveValue("2026-10-04");
  fireEvent.change(date, { target: { value: "2026-10-01" } });
  fireEvent.click(screen.getByRole("button", { name: "Add workout" }));

  await waitFor(() => expect(onSave).toHaveBeenCalled());
  const saved = onSave.mock.calls[0][0];
  expect(saved).toMatchObject({ date: "2026-10-01", distanceKm: 3.218688, met: 4.8 });
  expect(saved.speedMph).toBeCloseTo(4, 5);
});

it("fills in calories automatically and saves edits made directly in the field", async () => {
  const onSave = vi.fn<(workout: ManualWorkout) => Promise<void>>().mockResolvedValue(undefined);
  render(<WorkoutForm onSave={onSave} date="2026-10-04" />);
  fireEvent.click(screen.getByRole("button", { name: /strength/i }));
  fireEvent.change(screen.getByLabelText("Activity / exercise"), { target: { value: "Lat pulldown" } });
  const calories = screen.getByRole("spinbutton", { name: /estimated calories burned/i });
  expect(calories).toHaveValue(null);
  expect(screen.queryByRole("checkbox", { name: /enter calories manually/i })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/body weight/i), { target: { value: "80" } });
  const duration = screen.getByLabelText(/duration \(minutes\)/i);
  fireEvent.change(duration, { target: { value: "30" } });
  expect(calories).toHaveValue(147);
  fireEvent.change(duration, { target: { value: "40" } });
  expect(calories).toHaveValue(196);

  fireEvent.change(calories, { target: { value: "0" } });
  fireEvent.change(duration, { target: { value: "50" } });
  expect(calories).toHaveValue(0);
  fireEvent.click(screen.getByRole("button", { name: "Add workout" }));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ calories: 0, caloriesOverride: 0 })));
});

it("shows a saved override when editing and returns to the live estimate when cleared", async () => {
  const onSave = vi.fn<(workout: ManualWorkout) => Promise<void>>().mockResolvedValue(undefined);
  render(<WorkoutForm onSave={onSave} editing={{
    id: "saved-row", date: "2026-10-04", source: "manual", kind: "cardio", name: "Custom row",
    durationMinutes: 30, estimateWeightKg: 80, calories: 210, caloriesOverride: 210,
  }} />);
  const calories = screen.getByRole("spinbutton", { name: /estimated calories burned/i });
  expect(calories).toHaveValue(210);
  fireEvent.change(calories, { target: { value: "" } });
  expect(calories).toHaveValue(null);
  fireEvent.blur(calories);
  expect(calories).toHaveValue(126);
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ calories: 126 })));
  expect(onSave.mock.calls[0][0]).not.toHaveProperty("caloriesOverride");
});
