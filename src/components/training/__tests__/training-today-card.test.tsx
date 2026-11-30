import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { db } from '@/lib/training/training-db';
import { createRoutine } from '@/lib/training/repo';
import { getTodayIsoDate } from '@/stores/logger-store';
import { getWeekdayKey } from '@/lib/nutrition/goals';
import { TrainingTodayCard } from '../training-today-card';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

describe('TrainingTodayCard', () => {
  beforeEach(async () => {
    push.mockReset();
    await db.delete();
    await db.open();
  });
  it('shows a rest day when there is no routine today', async () => {
    render(<TrainingTodayCard />);
    expect(await screen.findByText('Rest day · No routine scheduled today')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/workouts/training');
  });
  it('starts the routine scheduled for today and opens its live session', async () => {
    await createRoutine({ name: 'Upper body', weekdays: [getWeekdayKey(getTodayIsoDate())] });
    render(<TrainingTodayCard />);
    await screen.findByText('Today · Upper body');
    fireEvent.click(screen.getByRole('button', { name: 'Start routine' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/workouts/training/session'));
    expect(await db.workoutSessions.where('status').equals('active').first()).toMatchObject({ routineName: 'Upper body' });
  });
});
