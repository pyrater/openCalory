import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { db } from '@/lib/db/opencalory-db';
import { QuickAddDrawer } from '../quick-add-drawer';

afterEach(() => vi.restoreAllMocks());

it('uses local save time when no meal is chosen and honors an explicit choice', async () => {
  const date = '2026-11-30';
  vi.spyOn(Date, 'now').mockReturnValue(new Date(2026, 10, 30, 7, 30).getTime());
  const onClose = vi.fn();
  const first = render(<QuickAddDrawer open date="2026-11-29" mealSlot="log" onClose={onClose} />);
  expect(screen.getByRole('option', { name: 'Auto' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Log date'), { target: { value: date } });
  fireEvent.change(screen.getByLabelText(/calories/i, { selector: 'input' }), { target: { value: '123' } });
  fireEvent.click(screen.getByRole('button', { name: /^log/i }));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  const rows = () => db.foodLogs.where('date').equals(date).toArray();
  expect((await rows()).map(row => row.mealSlot)).toEqual(['breakfast']);
  first.unmount();
  render(<QuickAddDrawer open date={date} mealSlot="log" onClose={onClose} />);
  fireEvent.change(screen.getByLabelText('Meal category'), { target: { value: 'dinner' } });
  fireEvent.change(screen.getByLabelText(/calories/i, { selector: 'input' }), { target: { value: '456' } });
  fireEvent.click(screen.getByRole('button', { name: /^log/i }));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
  expect((await rows()).find(row => row.nutritionSnapshot.calories === 456)?.mealSlot).toBe('dinner');
});
