import type { WorkoutSession } from '@/types/training';

export function loggedActivityMinutes(activities: WorkoutSession['activities'] = []): number {
  return activities.reduce((sum, activity) => sum + (activity.durationMinutes ?? 0), 0);
}

export function sessionDurationMinutes(session: Pick<WorkoutSession, 'activities' | 'startedAt' | 'finishedAt'>): number | null {
  // Explicit activity durations describe the workout, not the time spent logging it.
  const logged = loggedActivityMinutes(session.activities);
  if (logged > 0) return Math.round(logged * 10) / 10;
  return session.finishedAt == null ? null : Math.max(0, Math.round((session.finishedAt - session.startedAt) / 60000));
}
