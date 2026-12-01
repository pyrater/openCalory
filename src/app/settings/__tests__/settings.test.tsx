import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import * as profileClient from '@/lib/auth/profile-client';
import { ThemeProvider } from '@/components/theme/theme-provider';
import SettingsPage from '../page';

describe('SettingsPage', () => {
  it('places the signed-in account between guided setup and the goals calculator', async () => {
    const profile = vi.spyOn(profileClient, 'getActiveProfile').mockReturnValue({
      id: 'owner', name: 'Test Account', isOwner: true,
    });
    try {
      await act(async () => { render(<ThemeProvider><SettingsPage /></ThemeProvider>); });

      const guidedSetup = screen.getByRole('button', { name: 'Guided nutrition setup' });
      const account = screen.getByRole('region', { name: 'Test Account · Owner' });
      const goals = screen.getByRole('heading', { name: 'Goals & TDEE Calculator' });
      expect(guidedSetup.compareDocumentPosition(account) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(account.compareDocumentPosition(goals) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    } finally {
      profile.mockRestore();
    }
  });

  it('renders ThemeSwitcher, BackupPanel, and privacy sections', () => {
    render(
      <ThemeProvider>
        <SettingsPage />
      </ThemeProvider>
    );

    expect(screen.getByText('Settings & Preferences')).toBeInTheDocument();
    expect(screen.getByText('Theme & Appearance')).toBeInTheDocument();
    expect(screen.getByText('Goals & TDEE Calculator')).toBeInTheDocument();
    expect(screen.getByText('Data Backup & Restore')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export backup/i })).toBeInTheDocument();
    expect(screen.getByText(/adherence-neutral analytics/i)).toBeInTheDocument();
    expect(screen.getByText(/offline storage & privacy/i)).toBeInTheDocument();
  });
});
