import type { WorkoutSession } from '@/types/training';
import type { ManualWorkout } from '@/lib/workouts/model';
import { loggedActivityMinutes } from './session-duration';

function activityLabel(activity: ManualWorkout): string {
  const name = activity.activityName ?? activity.name;
  if (activity.kind === 'strength') return name.split(',')[0].trim() || 'Strength';
  if (/\b(run(?:ning)?|jog(?:ging)?)\b/i.test(name)) return 'Run';
  if (/\b(bik(?:e|ing)|bicycl(?:e|ing)|cycling)\b/i.test(name)) return 'Bike';
  if (/\bwalk(?:ing)?\b/i.test(name)) return 'Walk';
  return name.split(',')[0].trim() || 'Cardio';
}

export function automaticSessionTitle(session: Pick<WorkoutSession, 'routineId' | 'routineName' | 'activities' | 'exercises'>): string {
  if (session.routineId !== null) return session.routineName;
  const activities = session.activities ?? [];
  if (activities.length === 0) return session.exercises.length ? 'Strength' : 'Workout';

  const labels = new Set(activities.map(activityLabel));
  const cardio = activities.some((activity) => activity.kind === 'cardio');
  const hasLiveSets = session.exercises.length > 0;
  const strength = hasLiveSets || activities.some((activity) => activity.kind === 'strength');
  const label = cardio && strength ? 'Cardio + Strength'
    : labels.size === 1 && !hasLiveSets ? [...labels][0] : cardio ? 'Cardio' : 'Strength';
  const distanceKm = cardio && !strength && labels.size === 1
    ? activities.reduce((sum, activity) => sum + (activity.distanceKm ?? 0), 0) : 0;
  const minutes = loggedActivityMinutes(activities);
  const calories = activities.reduce((sum, activity) => sum + (activity.calories ?? 0), 0);
  const distance = distanceKm > 0 ? `${Number((distanceKm / 1.609344).toFixed(1))} mi ` : '';
  return `${distance}${label}${minutes > 0 ? ` ${Math.round(minutes * 10) / 10} min` : ''}${activities.some((activity) => activity.calories !== undefined) ? ` - ${Math.round(calories)} cal` : ''}`;
}

export function sessionTitle(session: Pick<WorkoutSession, 'title' | 'routineId' | 'routineName' | 'activities' | 'exercises'>): string {
  return session.title?.trim() || automaticSessionTitle(session);
}
