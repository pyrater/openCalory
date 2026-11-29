'use client';

import { useState, type FormEvent } from 'react';
import { UserRound } from 'lucide-react';
import { getActiveProfile, notifyProfileSessionChanged, profileFetch } from '@/lib/auth/profile-client';
import { clearActiveBrowserProfile } from '@/lib/db/opencalory-db';
import { TwoFactorSettings } from './two-factor-settings';

const inputClass = 'h-10 w-full rounded-xl border border-border/60 bg-surface-sub px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring';
const buttonClass = 'touch-target rounded-full border border-border/60 px-4 py-2 text-sm font-semibold hover:bg-surface-sub disabled:opacity-50';

export function ProfileSettingsCard() {
  const profile = getActiveProfile();
  const [name, setName] = useState(profile?.name ?? '');
  const [savedName, setSavedName] = useState(profile?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [shortcutKey, setShortcutKey] = useState('');
  const [twoFactor, setTwoFactor] = useState<boolean>();

  if (!profile) return null;

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Request failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function accountRequest(method: 'PATCH' | 'DELETE', body: Record<string, unknown>) {
    const response = await profileFetch('/api/auth/profiles', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || 'Profile request failed.');
    return data;
  }

  function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void perform(async () => {
      const data = await accountRequest('PATCH', { name: name.trim() });
      const updatedName = typeof data.profile?.name === 'string' ? data.profile.name : name.trim();
      setName(updatedName);
      setSavedName(updatedName);
      setMessage('Profile name saved.');
    });
  }

  function signOut() {
    void perform(async () => {
      const response = await profileFetch('/api/auth/sync-session', { method: 'DELETE' });
      if (!response.ok) throw new Error('Could not sign out. Connect to the server and retry.');
      notifyProfileSessionChanged();
      window.location.replace('/');
    });
  }

  function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void perform(async () => {
      await accountRequest('DELETE', { passphrase: fields.get('passphrase'), code: fields.get('code') });
      form.reset();
      try {
        await clearActiveBrowserProfile();
      } catch {
        window.alert('Your account was deleted, but this browser could not remove its saved copy. Close other openCalory tabs and remove site data on this device if needed.');
      } finally {
        notifyProfileSessionChanged();
        window.location.replace('/');
      }
    });
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border/50 bg-card p-4 sm:p-5" aria-labelledby="profile-settings-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <UserRound className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <h2 id="profile-settings-title" className="break-all text-base font-bold">{savedName}{profile.isOwner ? ' · Owner' : ''}</h2>
        </div>
        <button type="button" className={buttonClass} disabled={busy} onClick={signOut}>Log out</button>
      </div>
      <form onSubmit={rename} className="flex flex-wrap items-end gap-2">
        <label className="min-w-36 flex-1 space-y-1 text-sm">
          <span>Profile name</span>
          <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={60} required disabled={busy} />
        </label>
        <button type="submit" className={buttonClass} disabled={busy || !name.trim() || savedName === name.trim()}>Save name</button>
      </form>
      <TwoFactorSettings onStatusChange={setTwoFactor} />
      <details className="space-y-3 text-sm">
        <summary className="cursor-pointer font-semibold">Account controls</summary>
        <button type="button" className={buttonClass} disabled={busy} onClick={() => void perform(async () => {
          const data = await accountRequest('PATCH', { rotateShortcut: true });
          if (typeof data.shortcutKey !== 'string') throw new Error('No Shortcut key was returned.');
          setShortcutKey(data.shortcutKey);
          setMessage('New Apple Health Shortcut key generated. Update any existing Shortcut that used your previous key.');
        })}>Generate new Apple Health Shortcut key</button>
        {shortcutKey && <label className="block space-y-1"><span>New Shortcut key (shown once)</span><input className={inputClass} value={shortcutKey} readOnly onFocus={(event) => event.currentTarget.select()} /></label>}
        <div className="border-t border-border/50 pt-2">
          {!deleting ? (
            <button type="button" className="touch-target font-semibold text-destructive" disabled={busy} onClick={() => setDeleting(true)}>Delete my account</button>
          ) : (
            <form onSubmit={remove} className="space-y-3">
              <p>Delete this profile and its diary on the server and this browser? This cannot be undone. Export a backup first if you want a copy. Saved copies on other devices and backups are not erased.</p>
              <label className="block space-y-1">
                <span>Confirm your unlock key</span>
                <input className={inputClass} type="password" name="passphrase" autoComplete="current-password" maxLength={256} required disabled={busy} />
              </label>
              {twoFactor !== false && <label className="block space-y-1">
                <span>Authenticator or recovery code{twoFactor === undefined ? ' (if enabled)' : ''}</span>
                <input className={inputClass} name="code" autoComplete="one-time-code" maxLength={64} required={twoFactor === true} disabled={busy} />
              </label>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={buttonClass} disabled={busy} onClick={() => setDeleting(false)}>Cancel</button>
                <button type="submit" className={`${buttonClass} text-destructive`} disabled={busy}>Permanently delete my account</button>
              </div>
            </form>
          )}
        </div>
      </details>
      {message && <p className="text-sm text-muted-foreground" role="status">{message}</p>}
    </section>
  );
}
