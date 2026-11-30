import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/db/opencalory-db';
import type { FoodLogEntry } from '@/types/nutrition';
import { createMealShareHash, readMealShare, importSharedMeal, isMealShareLocation } from '../meal-share';

const food: FoodLogEntry = {
  id: 'original-id', foodId: 'private-catalog-id', name: 'Café & oats', date: '2026-01-02',
  mealSlot: 'breakfast', amount: 1.5, unit: 'cups', source: 'custom_food', note: 'private note', createdAt: 1234,
  nutritionSnapshot: { calories: 340, protein: 20, carbs: 40, fat: 10, fiber: 6, micros: { ironMg: 2 } },
};

describe('meal sharing', () => {
  beforeEach(async () => { await db.open(); await db.foodLogs.clear(); });

  it('previews only chosen food data and saves independent copies for the chosen date and meal', async () => {
    const hash = createMealShareHash([food, { ...food, name: 'Fruit' }]);
    const meal = readMealShare(hash);
    expect(meal?.entries).toEqual([
      { name: 'Café & oats', amount: 1.5, unit: 'cups', nutritionSnapshot: food.nutritionSnapshot },
      { name: 'Fruit', amount: 1.5, unit: 'cups', nutritionSnapshot: food.nutritionSnapshot },
    ]);
    expect(meal?.category).toBe('breakfast');
    expect(await db.foodLogs.count()).toBe(0);
    if (!meal) throw new Error('Preview was not decoded');
    const ids = await importSharedMeal(meal, '2026-04-15', 'lunch');
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(await db.foodLogs.get(ids[0])).toMatchObject({ date: '2026-04-15', mealSlot: 'lunch', name: 'Café & oats', nutritionSnapshot: food.nutritionSnapshot });
    expect(await db.foodLogs.get(ids[0])).not.toHaveProperty('note');
    expect(await db.foodLogs.get(ids[0])).not.toHaveProperty('foodId', food.foodId);
    expect(await db.foodLogs.get(food.id)).toBeUndefined();
    expect(await db.foodsCache.count()).toBe(0);
  });

  it('rejects broken or oversized links and validates date before any writes', async () => {
    expect(readMealShare('#share-meal=%%%')).toBeNull();
    expect(readMealShare(`#share-meal=${'A'.repeat(8193)}`)).toBeNull();
    expect(() => createMealShareHash([])).toThrow();
    const meal = readMealShare(createMealShareHash([food]))!;
    await expect(importSharedMeal(meal, '2026-02-30', 'dinner')).rejects.toThrow();
    expect(await db.foodLogs.count()).toBe(0);
  });

  it('returns to the share preview after sign-in without allowing another destination', () => {
    const hash = createMealShareHash([food]);
    expect(isMealShareLocation('/log', hash)).toBe(true);
    expect(isMealShareLocation('//another.site/log', hash)).toBe(false);
    expect(isMealShareLocation('/log', '#other')).toBe(false);
  });
});
