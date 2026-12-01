import { describe, expect, it } from 'vitest';
import { searchCustomRecipes } from '@/lib/foods/search-history';
import type { CustomRecipe } from '@/types/nutrition';

function recipe(name: string): CustomRecipe {
  return {
    id: name,
    name,
    ingredients: [],
    basis: 'perServing',
    totalGrams: 100,
    nutrientsPerBasis: { calories: 100, protein: 5, carbs: 10, fat: 4, fiber: 1 },
    micronutrientsPerBasis: {},
    defaultServings: 1,
    createdAt: 0,
  };
}

// Exercise the same recipe matcher the unified food search uses.
describe('searchCustomRecipes', () => {
  it('keeps accented words intact instead of matching disconnected fragments', () => {
    const matching = recipe('Mushroom pâté');
    expect(searchCustomRecipes([recipe('Sautéed peppers'), matching], 'pâté')).toEqual([matching]);
  });

  it('finds straight-apostrophe names when a keyboard inserts a curly apostrophe', () => {
    const matching = recipe("Chef's oats");
    expect(searchCustomRecipes([matching], 'Chef’s oats')).toEqual([matching]);
  });
});
