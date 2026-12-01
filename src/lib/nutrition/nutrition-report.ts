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
const macroKeys = ['calories', 'protein', 'carbs', 'fat'] as const;
type Intake = Record<typeof macroKeys[number], number>;
const amount = (value: number | undefined) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
interface NutrientSummary { label: string; unit: string; text: string; average: number | null; days: number; entries: number }
export interface NutritionReport {
  range: ReportRange;
  title: string;
  period: string;
  coverage: string;
  nutrients: NutrientSummary[];
  days: ReportDay[];
  analysis: {
    calendarDays: number; loggedDays: number; entries: number; daily: (number | null)[];
    average: Intake | null; macroEnergy: [number, number, number];
  };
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

function dailyIntake(food: FoodLogEntry[]): Intake {
  const totals: Intake = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  for (const { nutritionSnapshot } of food) for (const key of macroKeys) totals[key] += amount(nutritionSnapshot[key]);
  return totals;
}

export function buildNutritionReport(input: ReportInput): NutritionReport | null {
  const dates = reportDates(input.range);
  if (!dates) return null;
  const foods = byDate(input.food, dates);
  const weights = byDate(input.weight?.entries ?? [], dates);
  const workouts = byDate(input.workouts ?? [], dates);
  const logged = [...foods.values()].filter(entries => entries.length);
  const entries = logged.reduce((count, day) => count + day.length, 0);
  const intake = dailyIntake(logged.flat());
  const average = logged.length ? { ...intake } : null;
  if (average) for (const key of macroKeys) average[key] /= logged.length;
  const daily = [...foods.values()].map(day => day.length ? dailyIntake(day) : null);
  const nutrients = input.nutrients.map(key => {
    const [label, unit] = REPORT_NUTRIENTS[key];
    let total = 0, count = 0, days = 0;
    for (const entries of logged) {
      let recorded = false;
      for (const { nutritionSnapshot: snap } of entries) {
        const value = key === 'fiber' ? snap.fiber : snap.micros?.[key];
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
        total += value;
        count++;
        recorded = true;
      }
      if (recorded) days++;
    }
    return { label, unit, days, entries: count, average: days ? total / days : null,
      text: count ? `${reportNumber(total)} ${unit} recorded · ${reportNumber(total / days)} ${unit}/day with data · ${count} of ${entries} entries` : 'No nutrient data' };
  });
  return {
    range: { ...input.range }, title: 'Nutrition Report', period: `${input.range.start} to ${input.range.end}`,
    coverage: `${logged.length} of ${dates.length} days logged`, nutrients,
    analysis: { calendarDays: dates.length, loggedDays: logged.length, entries, average,
      daily: daily.map(day => day?.calories ?? null), macroEnergy: [intake.protein * 4, intake.carbs * 4, intake.fat * 9] },
    days: dates.map((date, index) => {
      const food = foods.get(date) ?? [];
      const details: ReportDetail[] = [];
      if (input.diary) details.push({ label: 'Food diary', lines: food.map(entry => `${entry.name} · ${reportNumber(entry.amount)} ${entry.unit} · ${reportNumber(entry.nutritionSnapshot.calories)} kcal`) });
      if (input.weight) {
        const unit = input.weight.unit;
        details.push({ label: 'Weight', lines: (weights.get(date) ?? []).filter(entry => Number.isFinite(entry.weightKg)).map(entry => `${reportNumber(entry.weightKg * (unit === 'lb' ? 2.2046226218 : 1))} ${unit}`) });
      }
      if (input.workouts) details.push({ label: 'Workouts', lines: (workouts.get(date) ?? []).map(entry => entry.text) });
      const day = daily[index];
      const totals = day ? `${reportNumber(day.calories)} kcal · ${reportNumber(day.protein)} g protein · ${reportNumber(day.carbs)} g carbs · ${reportNumber(day.fat)} g fat` : 'Unlogged';
      return { date, totals, details: details.filter(detail => detail.lines.length) };
    }),
  };
}
