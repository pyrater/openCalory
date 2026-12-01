import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ShareMealSheet } from '../meal-share';
import { readMealShare } from '@/lib/nutrition/meal-share';
import type { FoodLogEntry } from '@/types/nutrition';

const food: FoodLogEntry = {
  id: 'fixture', foodId: 'catalog-fixture', name: 'Café oats', date: '2026-01-02',
  mealSlot: 'breakfast', source: 'custom_food', amount: 1, unit: 'cup', createdAt: 1,
  note: 'Not for sharing', nutritionSnapshot: { calories: 300, protein: 10, carbs: 50, fat: 6, fiber: 3, micros: {} },
};

const code = 'x8pY6EmQ2uT1aK4mNZcdBw';

async function openShare({ share, copy = vi.fn().mockResolvedValue(undefined), entries = [food] }: {
  share?: Navigator['share']; copy?: (value: string) => Promise<void>; entries?: FoodLogEntry[];
} = {}) {
  const browser = Object.create(window.navigator);
  Object.defineProperties(browser, { share: { value: share }, clipboard: { value: { writeText: copy } } });
  vi.stubGlobal('navigator', browser);
  const request = vi.fn().mockResolvedValue(Response.json({ code }, { status: 201 }));
  vi.stubGlobal('fetch', request);
  render(<ShareMealSheet entries={entries} onClose={vi.fn()} />);
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
  return { copy, request, input: await screen.findByRole<HTMLInputElement>('textbox', { name: 'Share link' }) };
}

afterEach(() => vi.unstubAllGlobals());

it('opens native sharing on click with the same portable link as Copy link', async () => {
  const share = vi.fn<Navigator['share']>().mockResolvedValue(undefined);
  const { copy, input, request } = await openShare({ share, entries: [food, { ...food, name: 'Fruit' }] });
  expect(share).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Share…' }));
  expect(share).toHaveBeenCalledWith({ title: 'Shared meal from OpenCalory', url: input.value });
  expect(input.value).toBe(`${window.location.origin}/s/${code}`);
  expect(readMealShare(request.mock.calls[0][1].body)?.entries.map((entry) => entry.name)).toEqual(['Café oats', 'Fruit']);
  expect(copy).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Link copied'));
  expect(copy).toHaveBeenCalledWith(input.value);
});

it('treats native cancellation silently, but gives an explicit Copy link fallback for real errors', async () => {
  const share = vi.fn<Navigator['share']>()
    .mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'))
    .mockRejectedValueOnce(new DOMException('Not allowed', 'NotAllowedError'));
  const { copy } = await openShare({ share });
  const button = screen.getByRole('button', { name: 'Share…' });
  fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Use Copy link'));
  expect(copy).not.toHaveBeenCalled();
});

it('keeps manual link selection if native share and automatic clipboard access are unavailable', async () => {
  const { input } = await openShare({ copy: vi.fn().mockRejectedValue(new Error('Clipboard blocked')) });
  expect(screen.queryByRole('button', { name: 'Share…' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Copy the selected link'));
  expect(input).toHaveFocus();
  expect(input.selectionStart).toBe(0);
  expect(input.selectionEnd).toBe(input.value.length);
});
