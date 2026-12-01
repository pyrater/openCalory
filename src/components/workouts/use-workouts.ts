"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ManualWorkout, Workout } from "@/lib/workouts/model";
import { getActiveProfile, isProfileDocumentLocked, profileFetch, profileSessionLockedEvent } from "@/lib/auth/profile-client";

interface WorkoutResponse {
  workouts: Workout[];
  garminConnected: boolean;
}
interface PendingState {
  workouts: ManualWorkout[];
  deletedIds: string[];
}

function localKey(): string {
  const profile = getActiveProfile();
  const scope = profile ? (profile.isOwner ? "owner" : profile.id) : "offline";
  return `opencalory_workouts_v1:${scope}`;
}
function readLocal(key: string): { workouts: Workout[]; pending: PendingState } {
  try {
    const value = localStorage.getItem(key);
    if (value) {
      const parsed = JSON.parse(value) as { workouts?: Workout[]; pending?: PendingState };
      return { workouts: Array.isArray(parsed.workouts) ? parsed.workouts : [], pending: parsed.pending ?? { workouts: [], deletedIds: [] } };
    }
  } catch { /* unavailable or malformed cache */ }
  return { workouts: [], pending: { workouts: [], deletedIds: [] } };
}

/** Read the active browser profile's workout history without syncing or importing. */
export function readCachedWorkouts(): Workout[] {
  if (isProfileDocumentLocked()) return [];
  const { workouts, pending } = readLocal(localKey());
  return mergeWorkouts(workouts, pending);
}

export function useWorkouts() {
  const keyRef = useRef("");
  const pendingRef = useRef<PendingState>({ workouts: [], deletedIds: [] });
  const revisionRef = useRef(0);
  const syncQueue = useRef<Promise<void>>(Promise.resolve());
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [garminConnected, setGarminConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [locked, setLocked] = useState(false);
  const lockedRef = useRef(false);

  const persist = useCallback((next: Workout[], pending = pendingRef.current) => {
    setWorkouts(next);
    try { localStorage.setItem(keyRef.current, JSON.stringify({ workouts: next, pending })); } catch { /* offline cache is best-effort */ }
  }, []);

  const flush = useCallback(() => {
    const run = async () => {
      if (lockedRef.current || isProfileDocumentLocked()) return;
      const snapshotRevision = revisionRef.current;
      const snapshot = pendingRef.current;
      if (!snapshot.workouts.length && !snapshot.deletedIds.length) return;
      try {
        const response = await profileFetch("/api/workouts", {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(snapshot),
        });
        if (!response.ok) throw new Error(`Workout sync failed (${response.status})`);
        const data = await response.json() as WorkoutResponse;
        if (lockedRef.current || isProfileDocumentLocked()) return;
        setGarminConnected(data.garminConnected);
        if (revisionRef.current === snapshotRevision) {
          pendingRef.current = { workouts: [], deletedIds: [] };
          persist(data.workouts, pendingRef.current);
        } else {
          const latest = pendingRef.current;
          pendingRef.current = {
            workouts: latest.workouts,
            deletedIds: latest.deletedIds.filter(id => !snapshot.deletedIds.includes(id)),
          };
          persist(mergeWorkouts(data.workouts, pendingRef.current), pendingRef.current);
          void flushRef.current();
        }
        setError("");
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Workout sync is unavailable. Your entries are saved on this device.");
      }
    };
    syncQueue.current = syncQueue.current.then(run, run);
    return syncQueue.current;
  }, [persist]);
  const flushRef = useRef(flush);

  useEffect(() => {
    const key = localKey();
    keyRef.current = key;
    const local = readLocal(key);
    pendingRef.current = local.pending;
    // Hydrate the local-first cache after mount to keep server/client markup aligned.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    persist(local.workouts, local.pending);
    const lockEvent = profileSessionLockedEvent();
    const handleLock = () => { lockedRef.current = true; setLocked(true); };
    window.addEventListener(lockEvent, handleLock);
    let active = true;
    const load = async () => {
      const revisionAtRequest = revisionRef.current;
      try {
        const response = await profileFetch("/api/workouts", { cache: "no-store" });
        if (!response.ok) throw new Error(`Workout load failed (${response.status})`);
        const data = await response.json() as WorkoutResponse;
        if (!active || lockedRef.current || isProfileDocumentLocked()) return;
        setGarminConnected(data.garminConnected);
        if (revisionRef.current !== revisionAtRequest) return;
        if (pendingRef.current.workouts.length || pendingRef.current.deletedIds.length) {
          const combined = mergeWorkouts(data.workouts, pendingRef.current);
          persist(combined);
          void flushRef.current();
        } else {
          persist(data.workouts);
        }
        setError("");
      } catch (cause) {
        if (active) setError(cause instanceof Error ? `${cause.message}. Entries remain available offline.` : "Workout sync unavailable. Entries remain available offline.");
      } finally { if (active) setLoading(false); }
    };
    void load();
    const retry = () => { if (navigator.onLine) void flushRef.current(); };
    window.addEventListener("online", retry);
    return () => { active = false; window.removeEventListener(lockEvent, handleLock); window.removeEventListener("online", retry); };
  }, [persist]);

  const save = useCallback((entry: ManualWorkout) => {
    if (lockedRef.current || isProfileDocumentLocked()) return;
    const next = [...workouts.filter(item => item.id !== entry.id), entry];
    pendingRef.current = { ...pendingRef.current, workouts: [...pendingRef.current.workouts.filter(item => item.id !== entry.id), entry] };
    revisionRef.current += 1;
    persist(next);
    void flushRef.current();
  }, [persist, workouts]);

  const remove = useCallback((id: string) => {
    if (lockedRef.current || isProfileDocumentLocked()) return;
    const entry = workouts.find(item => item.id === id);
    if (!entry || entry.source !== "manual") return;
    const next = workouts.filter(item => item.id !== id);
    pendingRef.current = { workouts: pendingRef.current.workouts.filter(item => item.id !== id), deletedIds: [...new Set([...pendingRef.current.deletedIds, id])] };
    revisionRef.current += 1;
    persist(next);
    void flushRef.current();
  }, [persist, workouts]);

  const importGarmin = useCallback(async () => {
    if (locked || isProfileDocumentLocked()) return;
    setBusy(true); setError("");
    const run = async () => { try {
      if (lockedRef.current || isProfileDocumentLocked()) return null;
      const response = await profileFetch("/api/workouts/garmin", { method: "POST" });
      const data = await response.json() as WorkoutResponse & { imported?: number; error?: string };
      if (lockedRef.current || isProfileDocumentLocked()) return null;
      if (!response.ok) throw new Error(data.error ?? "Garmin import failed");
      setGarminConnected(data.garminConnected);
      persist(mergeWorkouts(data.workouts, pendingRef.current));
      setError("");
      return data.imported ?? 0;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Garmin import failed.");
      return null;
    } };
    const result = syncQueue.current.then(run);
    syncQueue.current = result.then(() => undefined);
    try { return await result; } finally { setBusy(false); }
  }, [locked, persist]);

  return { workouts, garminConnected, loading, busy, error, save, remove, importGarmin, setError };
}

function mergeWorkouts(server: Workout[], pending: PendingState): Workout[] {
  const byId = new Map<string, Workout>();
  for (const item of server) byId.set(item.id, item);
  for (const id of pending.deletedIds) byId.delete(id);
  for (const item of pending.workouts) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
}
