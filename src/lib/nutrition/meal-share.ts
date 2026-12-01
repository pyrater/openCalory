import { z } from 'zod';
import { isProfileDocumentLocked } from '@/lib/auth/profile-client';
import type { FoodLogEntry } from '@/types/nutrition';
import { mealCategory } from './meal-category';

const prefix = '#share-meal=';
const shortPrefix = '#s/';
const maxPayload = 8192;
export const MAX_MEAL_SHARE_BODY = prefix.length + maxPayload;
export const MEAL_SHARE_DAYS = 30;
export const MEAL_SHARE_API = '/api/meal-shares';
const maxEntries = 24;
const nutrient = z.number().min(0).max(10_000_000);
const category = z.enum(['breakfast', 'lunch', 'dinner', 'snack', 'log']);
const micronutrients = z.enum([
  'sodiumMg', 'potassiumMg', 'calciumMg', 'ironMg', 'magnesiumMg', 'zincMg', 'vitaminAMcg',
  'vitaminCMg', 'vitaminDMcg', 'vitaminB6Mg', 'vitaminB12Mcg', 'folateMcg', 'sugarG',
  'addedSugarG', 'saturatedFatG', 'cholesterolMg', 'caffeineMg', 'alcoholG',
]);
const entrySchema = z.object({
  name: z.string().trim().min(1).max(250),
  amount: z.number().min(0).max(1_000_000),
  unit: z.string().trim().min(1).max(60),
  nutritionSnapshot: z.object({
    calories: nutrient, protein: nutrient, carbs: nutrient, fat: nutrient, fiber: nutrient,
    micros: z.partialRecord(micronutrients, nutrient),
  }),
});
const mealSchema = z.object({
  v: z.literal(1),
  category,
  entries: z.array(entrySchema).min(1).max(maxEntries),
});
export type SharedMeal = z.infer<typeof mealSchema>;

export function createMealShareHash(entries: readonly FoodLogEntry[]): string {
  if (!entries.length || entries.length > maxEntries) throw new Error(`Choose 1–${maxEntries} foods per link.`);
  const first = mealCategory(entries[0].mealSlot);
  const meal = mealSchema.safeParse({
    v: 1,
    category: entries.every((entry) => mealCategory(entry.mealSlot) === first) ? first : 'log',
    entries: entries.map(({ name, amount, unit, nutritionSnapshot }) => ({
      name, amount, unit,
      nutritionSnapshot: {
        ...nutritionSnapshot,
        micros: Object.fromEntries(micronutrients.options.flatMap((key) => {
          const value = nutritionSnapshot?.micros?.[key];
          return value === undefined ? [] : [[key, value]];
        })),
      },
    })),
  });
  if (!meal.success) throw new Error('One or more foods have details that cannot be shared.');
  return encodeMealShare(meal.data);
}

export function encodeMealShare(meal: SharedMeal): string {
  const bytes = new TextEncoder().encode(JSON.stringify(meal));
  if (bytes.length > maxPayload) throw new Error('This meal is too large for one link. Select fewer foods.');
  const payload = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (payload.length > maxPayload) throw new Error('This meal is too large for one link. Select fewer foods.');
  return prefix + payload;
}

export function isMealShareHash(hash: string): boolean {
  return hash.startsWith(prefix);
}

export function readMealShare(hash: string): SharedMeal | null {
  if (!isMealShareHash(hash)) return null;
  const payload = hash.slice(prefix.length);
  if (!payload || payload.length > maxPayload || !/^[A-Za-z0-9_-]+$/.test(payload)) return null;
  try {
    const raw = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const json = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)));
    const parsed = mealSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function isMealShareCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{22}$/.test(value);
}

export function mealShareCodeFromHash(hash: string): string | null {
  const code = hash.slice(shortPrefix.length);
  return hash.startsWith(shortPrefix) && isMealShareCode(code) ? code : null;
}

export function shortMealShareDestination(code: string): string {
  return `/log${shortPrefix}${code}`;
}

export function isMealShareLocation(path: string, hash: string): boolean {
  return (path === '/log' || path === '/log/') && (isMealShareHash(hash) || Boolean(mealShareCodeFromHash(hash)));
}

export function redirectAfterMealShareSignIn(): void {
  // Reload even when the destination is unchanged so app boot can bind the new profile.
  if (isMealShareLocation(window.location.pathname, window.location.hash)) window.location.reload();
  else window.location.replace('/');
}

export async function importSharedMeal(meal: SharedMeal, date: string, slot: string): Promise<string[]> {
  const validated = mealSchema.parse(meal);
  const targetDate = z.iso.date().parse(date);
  const targetSlot = category.parse(slot);
  const { db, generateId } = await import('@/lib/db/opencalory-db');
  const now = Date.now();
  const copies: FoodLogEntry[] = validated.entries.map((entry, index) => {
    const id = generateId();
    return { ...entry, id, foodId: `quick-add-${id}`, source: 'quick_add', date: targetDate, mealSlot: targetSlot, createdAt: now + index };
  });
  await db.transaction('rw', db.foodLogs, async () => {
    if (isProfileDocumentLocked()) throw new Error('Profile changed. Reload and sign in before adding this meal.');
    await db.foodLogs.bulkAdd(copies);
  });
  return copies.map((entry) => entry.id);
}
