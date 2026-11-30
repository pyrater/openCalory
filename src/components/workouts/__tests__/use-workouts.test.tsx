import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkouts } from "@/components/workouts/use-workouts";
import type { ManualWorkout } from "@/lib/workouts/model";

const profileFetch = vi.fn();
vi.mock("@/lib/auth/profile-client", () => ({
  getActiveProfile: () => null,
  isProfileDocumentLocked: () => false,
  profileFetch: (...args: unknown[]) => profileFetch(...args),
  profileSessionLockedEvent: () => "test-profile-lock",
}));

const manual: ManualWorkout = {
  id: "run-1", date: "2026-11-30", name: "Easy run", kind: "cardio",
  source: "manual", durationMinutes: 25, calories: 210,
};
const response = (workouts: unknown[] = [], garminConnected = false, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => ({ workouts, garminConnected }),
});

beforeEach(() => { profileFetch.mockReset(); });

describe("useWorkouts", () => {
  it("loads and persists manual workouts through the bound API contract", async () => {
    profileFetch.mockResolvedValueOnce(response()).mockResolvedValueOnce(response([manual]));
    const { result } = renderHook(() => useWorkouts());
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.save(manual));
    await waitFor(() => expect(profileFetch).toHaveBeenCalledTimes(2));
    const [url, init] = profileFetch.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/workouts");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({ workouts: [manual], deletedIds: [] });
    await waitFor(() => expect(result.current.workouts).toEqual([manual]));
  });

  it("keeps writes on device when the API is unavailable", async () => {
    profileFetch.mockResolvedValue(response([], false, 503));
    const { result } = renderHook(() => useWorkouts());
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.save(manual));
    await waitFor(() => expect(result.current.error).toContain("503"));
    expect(result.current.workouts).toEqual([manual]);
    const cached = JSON.parse(localStorage.getItem("opencalory_workouts_v1:offline") ?? "{}");
    expect(cached.workouts).toEqual([manual]);
    expect(cached.pending.workouts).toEqual([manual]);
  });

  it("does not add a Garmin activity to manual payloads", async () => {
    const garmin = { id: "garmin-activity-1", date: "2026-11-29", name: "Ride", kind: "cardio", source: "garmin", durationMinutes: 60, distanceKm: 22 };
    profileFetch.mockResolvedValueOnce(response([garmin], true));
    const { result } = renderHook(() => useWorkouts());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.garminConnected).toBe(true);
    expect(result.current.workouts).toEqual([garmin]);
    act(() => result.current.remove(garmin.id));
    expect(result.current.workouts).toEqual([garmin]);
    expect(profileFetch).toHaveBeenCalledTimes(1);
  });
});
