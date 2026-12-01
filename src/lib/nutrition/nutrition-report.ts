import { z } from 'zod';
import type { FoodLogEntry, WeightLogEntry } from '@/types/nutrition';

export const MAX_REPORT_DAYS = 366;
export const REPORT_NUTRIENTS = {
  fiber: ['Fiber', 'g'], sodiumMg: ['Sodium', 'mg'], sugarG: ['Sugar', 'g'],
  saturatedFatG: ['Saturated fat', 'g'], potassiumMg: ['Potassium', 'mg'],
  calciumMg: ['Calcium', 'mg'], ironMg: ['Iron', 'mg'], vitaminDMcg: ['Vitamin D', 'mcg'],
} as const;
export type ReportNutrient = keyof typeof REPORT_NUTRIENTS;
export interface ReportRange { start: string; end: string }
interface ReportDetail { label: string; lines: string[] }
interface ReportDay { date: string; totals: string; details: ReportDetail[] }
export interface NutritionReport {
  range: ReportRange;
  title: string;
  period: string;
  coverage: string;
  nutrients: { label: string; text: string }[];
  days: ReportDay[];
}
interface ReportInput {
  range: ReportRange;
  food: FoodLogEntry[];
  nutrients: ReportNutrient[];
  diary?: boolean;
  weight?: { unit: 'kg' | 'lb'; entries: Pick<WeightLogEntry, 'date' | 'weightKg'>[] };
  workouts?: { date: string; text: string }[];
}

const dateSchema = z.iso.date();
export function reportDates({ start, end }: ReportRange): string[] | null {
  if (!dateSchema.safeParse(start).success || !dateSchema.safeParse(end).success || start > end) return null;
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = Date.parse(`${end}T00:00:00Z`);
  const dates: string[] = [];
  while (cursor.getTime() <= last) {
    if (dates.length === MAX_REPORT_DAYS) return null;
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

const decimal = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export const reportNumber = (value: number) => decimal.format(value);

function byDate<T extends { date: string }>(entries: T[], dates: string[]) {
  const groups = new Map(dates.map(date => [date, [] as T[]]));
  for (const entry of entries) groups.get(entry.date)?.push(entry);
  return groups;
}

function dailyTotals(food: FoodLogEntry[]) {
  if (!food.length) return 'Unlogged';
  const sum = (key: 'calories' | 'protein' | 'carbs' | 'fat') => reportNumber(food.reduce((total, { nutritionSnapshot }) => total + (nutritionSnapshot[key] || 0), 0));
  return `${sum('calories')} kcal · ${sum('protein')} g protein · ${sum('carbs')} g carbs · ${sum('fat')} g fat`;
}

export function buildNutritionReport(input: ReportInput): NutritionReport | null {
  const dates = reportDates(input.range);
  if (!dates) return null;
  const foods = byDate(input.food, dates);
  const weights = byDate(input.weight?.entries ?? [], dates);
  const workouts = byDate(input.workouts ?? [], dates);
  const logged = [...foods.values()].filter(entries => entries.length);
  const nutrients = input.nutrients.map(key => {
    const [label, unit] = REPORT_NUTRIENTS[key];
    let total = 0, count = 0, days = 0;
    for (const entries of logged) {
      let recorded = false;
      for (const { nutritionSnapshot: snap } of entries) {
        const value = key === 'fiber' ? snap.fiber : snap.micros?.[key];
        if (typeof value !== 'number' || !Number.isFinite(value)) continue;
        total += value;
        count++;
        recorded = true;
      }
      if (recorded) days++;
    }
    return { label, text: count ? `${reportNumber(total)} ${unit} recorded · ${reportNumber(total / days)} ${unit}/day with data · ${count} of ${logged.flat().length} entries` : 'No nutrient data' };
  });
  return {
    range: { ...input.range }, title: 'Nutrition Report', period: `${input.range.start} to ${input.range.end}`,
    coverage: `${logged.length} of ${dates.length} days logged`, nutrients,
    days: dates.map(date => {
      const food = foods.get(date) ?? [];
      const details: ReportDetail[] = [];
      if (input.diary) details.push({ label: 'Food diary', lines: food.map(entry => `${entry.name} · ${reportNumber(entry.amount)} ${entry.unit} · ${reportNumber(entry.nutritionSnapshot.calories)} kcal`) });
      if (input.weight) {
        const unit = input.weight.unit;
        details.push({ label: 'Weight', lines: (weights.get(date) ?? []).filter(entry => Number.isFinite(entry.weightKg)).map(entry => `${reportNumber(entry.weightKg * (unit === 'lb' ? 2.2046226218 : 1))} ${unit}`) });
      }
      if (input.workouts) details.push({ label: 'Workouts', lines: (workouts.get(date) ?? []).map(entry => entry.text) });
      return { date, totals: dailyTotals(food), details: details.filter(detail => detail.lines.length) };
    }),
  };
}

// Both renderers consume these exact labels and values from the preview snapshot.
export function reportSections(report: NutritionReport): { title: string; rows: ReportDetail[] }[] {
  return [
    ...(report.nutrients.length ? [{ title: 'Selected nutrients', rows: report.nutrients.map(({ label, text }) => ({ label, lines: [text] })) }] : []),
    { title: 'Daily totals', rows: report.days.flatMap(day => [{ label: day.date, lines: [day.totals] }, ...day.details]) },
  ];
}
