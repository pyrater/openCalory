import { describe, expect, it } from 'vitest';
import { resolveNewMealSlot } from '../meal-category';

const localTime = (hour: number, minute = 0) => new Date(2026, 10, 30, hour, minute).getTime();

describe('automatic meal categories', () => {
  it.each([
    [0, 0, 'snack'], [4, 59, 'snack'], [5, 0, 'breakfast'], [8, 59, 'breakfast'],
    [9, 0, 'snack'], [10, 59, 'snack'], [11, 0, 'lunch'], [13, 59, 'lunch'],
    [14, 0, 'snack'], [16, 59, 'snack'], [17, 0, 'dinner'], [20, 59, 'dinner'],
    [21, 0, 'snack'], [23, 59, 'snack'],
  ] as const)('at %i:%i saves to %s', (hour, minute, category) => {
    expect(resolveNewMealSlot('log', localTime(hour, minute))).toBe(category);
    expect(resolveNewMealSlot(undefined, localTime(hour, minute))).toBe(category);
  });

  it.each(['breakfast', 'lunch', 'dinner', 'snack', 'custom-slot'])('keeps the given slot %s', (slot) => {
    expect(resolveNewMealSlot(slot, localTime(3))).toBe(slot);
  });
});
