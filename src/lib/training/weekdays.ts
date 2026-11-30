import type { WeekdayKey } from '@/types/nutrition';

export const WEEKDAY_ORDER: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const WEEKDAY_SHORT: Record<WeekdayKey, { letter: string; short: string; long: string }> = {
  mon: { letter: 'M', short: 'Mon', long: 'Monday' },
  tue: { letter: 'T', short: 'Tue', long: 'Tuesday' },
  wed: { letter: 'W', short: 'Wed', long: 'Wednesday' },
  thu: { letter: 'T', short: 'Thu', long: 'Thursday' },
  fri: { letter: 'F', short: 'Fri', long: 'Friday' },
  sat: { letter: 'S', short: 'Sat', long: 'Saturday' },
  sun: { letter: 'S', short: 'Sun', long: 'Sunday' },
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-29" -> "Sun 29 Nov" (without timezone shifts). */
export function formatShortDateEs(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const weekday = WEEKDAY_ORDER[(d.getDay() + 6) % 7];
  return `${WEEKDAY_SHORT[weekday].short} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** Monday for an ISO date, as ISO. */
export function startOfWeekIso(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toIso(d);
}

export function addDaysIso(iso: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setDate(d.getDate() + days);
  return toIso(d);
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
