import type { WorkoutSession } from '@/types/training';

export const FREE_SESSION_TITLE = 'Free session';

export function sessionTitle(session: Pick<WorkoutSession, 'routineId' | 'routineName'>): string {
  return session.routineId === null ? FREE_SESSION_TITLE : session.routineName;
}
