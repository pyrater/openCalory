export type StoragePlace = 'pantry' | 'fridge' | 'freezer';
export const PANTRY_STORAGE_KEY = 'opencalory-pantry-v1';
export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];
export interface PantryItem { id: string; name: string; quantity: string; place: StoragePlace; updatedAt: number }

export function dedupePantry(items: PantryItem[]): PantryItem[] {
 const result = new Map<string, PantryItem>();
 for (const item of items) { const key = item.name.trim().toLocaleLowerCase(); if (!key) continue; const prior = result.get(key); result.set(key, prior ? { ...prior, quantity: [prior.quantity, item.quantity].filter(Boolean).join(' + '), place: prior.place === item.place ? prior.place : item.place, updatedAt: Math.max(prior.updatedAt, item.updatedAt) } : { ...item, name: item.name.trim() }); }
 return [...result.values()];
}
export function missingIngredients(ingredients: string[], inventory: string[]): string[] { const have = new Set(inventory.map(x => x.trim().toLocaleLowerCase())); return ingredients.filter(x => !have.has(x.trim().toLocaleLowerCase())); }
