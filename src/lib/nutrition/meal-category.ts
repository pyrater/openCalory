export const MEAL_CATEGORIES = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snack', label: 'Snack' },
] as const;

export type MealCategory = (typeof MEAL_CATEGORIES)[number]['id'];

export function mealCategory(slot?: string): MealCategory | 'log' {
  const key = slot?.trim().toLowerCase();
  return key === 'snacks' ? 'snack' : MEAL_CATEGORIES.find(meal => meal.id === key)?.id ?? 'log';
}

export function getMealCategoryLabel(slot?: string): string | null {
  const label = MEAL_CATEGORIES.find(meal => meal.id === mealCategory(slot))?.label;
  const custom = slot?.trim();
  return label ?? (custom && custom.toLowerCase() !== 'log' ? custom : null);
}

/** Resolve new entries at save time using the browser's local clock. */
export function resolveNewMealSlot(slot?: string, timestamp = Date.now()): string {
  const key = slot?.trim().toLowerCase();
  const category = mealCategory(slot);
  if (category !== 'log') return category;
  // Keep any explicitly provided custom slot rather than reclassifying it.
  if (slot && key && key !== 'log') return slot;
  const hour = new Date(timestamp).getHours();
  if (hour >= 5 && hour < 9) return 'breakfast';
  if (hour >= 11 && hour < 14) return 'lunch';
  if (hour >= 17 && hour < 21) return 'dinner';
  return 'snack';
}
