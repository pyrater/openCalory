'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { notifyProfileSessionChanged } from '@/lib/auth/profile-client';
import { PROFILE_KEY_MIN_LENGTH } from '@/lib/auth/profile-contract';
import { redirectAfterMealShareSignIn } from '@/lib/nutrition/meal-share';

const inputClass = 'h-10 w-full rounded-xl border border-border/60 bg-surface-sub px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring';
const submitClass = 'touch-target h-10 w-full rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50';

export function ProfileLogin({ canAdd, unavailable = false }: { canAdd: boolean; unavailable?: boolean }) {
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (needsCode && !busy) codeInput.current?.focus(); }, [needsCode, busy]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const passphrase = fields.get('passphrase');
    const payload = adding
      ? { name: fields.get('name'), passphrase, masterKey: fields.get('masterKey') }
      : { passphrase, code: fields.get('code') };
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(adding ? '/api/auth/profiles' : '/api/auth/sync-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
      });
      const data = await response.json();
      if (!adding && data.secondFactorRequired === true) {
        setNeedsCode(true);
        setMessage(data.error);
        if (codeInput.current) codeInput.current.value = '';
        return;
      }
      if (!response.ok || !data.ok || (!adding && (!data.profileMode || !data.profile))) {
        setMessage(data.error || 'Could not complete the request.');
        return;
      }
      form.reset();
      if (adding) {
        setAdding(false);
        setMessage('Profile created. Sign in with its new unlock key.');
      } else {
        notifyProfileSessionChanged();
        redirectAfterMealShareSignIn();
      }
    } catch {
      setMessage('Could not reach the server. Try again when connected.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="w-full max-w-sm space-y-4 rounded-2xl border border-border/60 bg-card p-5 text-foreground shadow-xl" aria-labelledby="profile-login-title">
      <div className="flex items-center gap-3">
        <KeyRound className="size-5 shrink-0 text-primary" aria-hidden="true" />
        <h2 id="profile-login-title" className="text-base font-bold">{adding ? 'Add a profile' : 'Sign in to openCalory'}</h2>
      </div>
      {unavailable ? (
        <>
          <p className="text-sm text-muted-foreground">Connect to the openCalory server to verify your profile.</p>
          <button type="button" className={submitClass} onClick={() => window.location.reload()}>Retry connection</button>
        </>
      ) : (
        <form key={String(adding)} onSubmit={submit} className="space-y-3">
          {adding && (
            <label className="block space-y-1 text-sm">
              <span>Profile name</span>
              <input className={inputClass} name="name" maxLength={60} autoComplete="off" required disabled={busy} />
            </label>
          )}
          <label className="block space-y-1 text-sm">
            <span>{adding ? 'New profile unlock key' : 'Profile unlock key'}</span>
            <input className={inputClass} name="passphrase" type="password" minLength={adding ? PROFILE_KEY_MIN_LENGTH : undefined} maxLength={256} autoComplete={adding ? 'new-password' : 'current-password'} required disabled={busy} onChange={() => { if (needsCode) { setNeedsCode(false); setMessage(''); } }} />
          </label>
          {!adding && needsCode && (
            <label className="block space-y-1 text-sm">
              <span>Authenticator or recovery code</span>
              <input ref={codeInput} className={inputClass} name="code" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} maxLength={64} required disabled={busy} />
            </label>
          )}
          {adding && (
            <label className="block space-y-1 text-sm">
              <span>Household master key</span>
              <input className={inputClass} name="masterKey" type="password" maxLength={256} autoComplete="off" required disabled={busy} />
            </label>
          )}
          <button type="submit" className={submitClass} disabled={busy}>{busy ? 'Please wait…' : adding ? 'Create profile' : 'Sign in'}</button>
          {canAdd && (
            <button type="button" className="touch-target w-full rounded-full text-sm font-semibold text-muted-foreground hover:text-foreground" disabled={busy} onClick={() => {
              setAdding(!adding);
              setNeedsCode(false);
              setMessage('');
            }}>{adding ? 'Back to sign in' : 'Add profile with master key'}</button>
          )}
        </form>
      )}
      {message && <p className="text-sm text-muted-foreground" role="status">{message}</p>}
    </section>
  );
}
