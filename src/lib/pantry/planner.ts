import type { AiMealIdea } from '@/lib/ai/schemas';
import { AI_HARD_CAP_MS, AI_IDLE_MS, MEAL_SCAN_STREAM, readAiProgressResult } from '@/lib/ai/meal-scan-progress';
import { getBoundProfileStorageId, isProfileDocumentLocked, profileFetch } from '@/lib/auth/profile-client';
import { db } from '@/lib/db/opencalory-db';
import { DEFAULT_RDA_MICROS, resolveGoalsForDate } from '@/lib/nutrition/goals';
import type { UserGoals } from '@/types/nutrition';
import { PANTRY_STORAGE_KEY, type MealSlot, type PantryItem } from './model';

export interface PlanMeal { date: string; slot: MealSlot; idea: AiMealIdea }
export interface PantryState { items: PantryItem[]; plan: PlanMeal[]; preferences: string }

const key = () => `${PANTRY_STORAGE_KEY}:${getBoundProfileStorageId()}`;
const SHARE = { breakfast: 0.25, lunch: 0.30, dinner: 0.35, snack: 0.10 };
const defaults: UserGoals = { id: 'active', dailyCalories: 2000, proteinG: 150, carbsG: 200, fatG: 65, fiberG: 30, micronutrientTargets: { ...DEFAULT_RDA_MICROS }, mealSlots: [], updatedAt: 0 };

export function readPantry(): PantryState {
  try {
    const saved = JSON.parse(localStorage.getItem(key()) || 'null');
    if (Array.isArray(saved)) return { items: saved, plan: [], preferences: '' };
    if (saved && Array.isArray(saved.items) && Array.isArray(saved.plan) && typeof saved.preferences === 'string') return saved;
  } catch { /* A new or unavailable browser store starts empty. */ }
  return { items: [], plan: [], preferences: '' };
}

export function savePantry(state: PantryState) {
  if (isProfileDocumentLocked()) throw new Error('Profile changed; reload before saving.');
  localStorage.setItem(key(), JSON.stringify(state));
}

export function dateOffset(date: string, days: number): string {
  const offset = new Date(`${date}T12:00:00Z`);
  offset.setUTCDate(offset.getUTCDate() + days);
  return offset.toISOString().slice(0, 10);
}

export function mergePlan(current: PlanMeal[], incoming: PlanMeal[]) {
  const entries = new Map(current.map(meal => [`${meal.date}:${meal.slot}`, meal]));
  for (const meal of incoming) entries.set(`${meal.date}:${meal.slot}`, meal);
  return [...entries.values()];
}

export async function requestPlanDay(date: string, slots: MealSlot[], state: PantryState, signal: AbortSignal, onProgress: (label: string) => void): Promise<PlanMeal[]> {
  const [goals, recipes] = await Promise.all([db.userGoals.get('active'), db.customRecipes.limit(20).toArray()]);
  const target = resolveGoalsForDate(goals ?? defaults, date);
  const share = slots.reduce((sum, slot) => sum + SHARE[slot], 0);
  const preferencePrompt = [
    `Preferences and ingredients to avoid: ${state.preferences.slice(0, 500) || 'none provided'}.`,
    `Inventory: ${state.items.slice(0, 40).map(i => `${i.name} (${i.place}${i.quantity ? `, ${i.quantity}` : ''})`).join(', ') || 'none provided'}.`,
    `Saved recipe names for inspiration: ${recipes.map(r => r.name).join(', ') || 'none'}.`,
  ].join('\n');
  const connection = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const watch = (ms: number) => { clearTimeout(timeout); timeout = setTimeout(() => connection.abort(), ms); };
  watch(AI_HARD_CAP_MS + 15_000);
  try {
    const response = await profileFetch('/api/ai/meal-ideas', {
      method: 'POST', signal: AbortSignal.any([signal, connection.signal]),
      headers: { 'Content-Type': 'application/json', Accept: MEAL_SCAN_STREAM },
      body: JSON.stringify({ planSlots: slots, preferencePrompt, remaining: {
        calories: target.dailyCalories * share, protein: target.proteinG * share, carbs: target.carbsG * share,
        fat: target.fatG * share, fiber: (target.fiberG ?? 30) * share,
      } }),
    });
    const { status, data } = await readAiProgressResult<{ ideas?: AiMealIdea[] }>(response, (phase, chunks) => {
      if (phase === 'receiving_output') onProgress(`Receiving AI response${chunks ? ` · ${chunks} chunks` : ''}`);
      else if (phase === 'preparing_review') onProgress('Preparing meals…');
      else if (phase !== 'waiting_for_ai') onProgress('AI connected · waiting for output…');
    }, () => watch(AI_IDLE_MS + 15_000), 'meal plan');
    signal.throwIfAborted();
    if (status < 200 || status >= 300) throw new Error(data.error || `Meal planning failed (${status}).`);
    return slots.map(slot => {
      const idea = data.ideas?.find(item => item.slot === slot);
      if (!idea) throw new Error(`Missing ${slot}; please retry.`);
      return { date, slot, idea };
    });
  } finally { clearTimeout(timeout); }
}
