import { describe, expect, it } from 'vitest';
import type { FoodLogEntry } from '@/types/nutrition';
import { buildNutritionReport, reportDates } from '../nutrition-report';

const food: FoodLogEntry = {
  id: 'food', date: '2026-03-07', foodId: 'oats', name: 'Oats', source: 'staple',
  amount: 80, unit: 'g', createdAt: 10,
  nutritionSnapshot: { calories: 300, protein: 10, carbs: 40, fat: 8, fiber: 5, micros: { sodiumMg: 20 } },
};
const range = { start: '2026-03-07', end: '2026-03-09' };

describe('nutrition reports', () => {
  it('uses inclusive calendar dates and rejects invalid or oversized ranges', () => {
    expect(reportDates(range)).toEqual(['2026-03-07', '2026-03-08', '2026-03-09']);
    expect(reportDates({ start: '2026-02-30', end: '2026-03-09' })).toBeNull();
    expect(reportDates({ start: range.end, end: range.start })).toBeNull();
    expect(reportDates({ start: '2025-01-01', end: '2026-03-09' })).toBeNull();
  });

  it('distinguishes an unlogged day from zero, limits the range, and reports nutrient coverage', () => {
    const zero = { ...food, date: range.end, nutritionSnapshot: { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, micros: {} } };
    const report = buildNutritionReport({ range, food: [food, { ...food, id: 'second' }, zero, { ...food, date: '2026-03-10' }], nutrients: ['sodiumMg', 'ironMg'] });
    expect(report?.days.map(day => day.totals)).toEqual([
      '600 kcal · 20 g protein · 80 g carbs · 16 g fat',
      'Unlogged',
      '0 kcal · 0 g protein · 0 g carbs · 0 g fat',
    ]);
    expect(report?.nutrients.map(row => row.text)).toEqual([
      '40 mg recorded · 40 mg/day with data · 2 of 3 entries',
      'No nutrient data',
    ]);
    expect(report?.days[0].details).toEqual([]);
    expect(report?.analysis).toMatchObject({
      loggedDays: 2, calendarDays: 3, entries: 3,
      daily: [600, null, 0], average: { calories: 300, protein: 10, carbs: 40, fat: 8 },
      macroEnergy: [80, 320, 144],
    });
    expect(report?.nutrients[0]).toMatchObject({ average: 40, entries: 2, days: 1, unit: 'mg' });
    expect(report?.nutrients[1]).toMatchObject({ average: null, entries: 0, days: 0 });
  });

  it('shows only opted-in details within the range and keeps empty food days unlogged', () => {
    const report = buildNutritionReport({ range, food: [food], nutrients: [], diary: true,
      weight: { unit: 'kg', entries: [{ date: '2026-03-08', weightKg: 80 }, { date: '2026-03-10', weightKg: 999 }] },
      workouts: [{ date: '2026-03-08', text: 'Evening run · 23 min' }, { date: '2026-03-06', text: 'Outside' }],
    });
    expect(report?.days[0].details[0]).toMatchObject({ label: 'Food diary', lines: ['Oats · 80 g · 300 kcal'] });
    expect(report?.days[1]).toMatchObject({ totals: 'Unlogged', details: [
      { label: 'Weight', lines: ['80 kg'] }, { label: 'Workouts', lines: ['Evening run · 23 min'] },
    ] });
    expect(JSON.stringify(report)).not.toMatch(/999|Outside/);
  });
});