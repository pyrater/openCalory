'use client';

import Image from 'next/image';
import { useEffect, useState, type FormEvent } from 'react';
import { profileFetch } from '@/lib/auth/profile-client';

const endpoint = '/api/auth/totp';
const input = 'h-10 w-full rounded-xl border border-border/60 bg-surface-sub px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring';
const button = 'touch-target rounded-full border border-border/60 px-4 py-2 text-sm font-semibold hover:bg-surface-sub disabled:opacity-50';

type Setup = { secret: string; qrCode: string };

export function TwoFactorSettings({ onStatusChange }: { onStatusChange: (enabled: boolean) => void }) {
  const [enabled, setEnabled] = useState<boolean>();
  const [action, setAction] = useState<'start' | 'confirm' | 'disable' | null>(null);
  const [setup, setSetup] = useState<Setup>();
  const [recovery, setRecovery] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void profileFetch(endpoint, { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!controller.signal.aborted) { setEnabled(data.enabled); onStatusChange(data.enabled); }
    }).catch(() => { if (!controller.signal.aborted) setMessage('Could not load two-step verification. Reload to try again.'); });
    return () => controller.abort();
  }, [onStatusChange]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    try {
      const response = await profileFetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, passphrase: fields.get('passphrase'), code: fields.get('code') }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not update two-step verification.');
      if (action === 'start') { setSetup({ secret: data.secret, qrCode: data.qrCode }); setAction('confirm'); }
      else {
        setSetup(undefined);
        setAction(null);
        setEnabled(data.enabled);
        onStatusChange(data.enabled);
        setRecovery(data.recoveryCodes ?? []);
        setMessage(data.enabled ? 'Two-step verification is on.' : 'Two-step verification is off.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update two-step verification.');
    } finally { setBusy(false); }
  }

  return (
    <section className="space-y-3 border-t border-border/50 pt-3 text-sm" aria-labelledby="two-factor-title">
      <h3 id="two-factor-title" className="font-semibold">Two-step verification</h3>
      {enabled !== undefined && <p className="text-muted-foreground">{enabled ? 'On · Sign-in requires your unlock key and a verification code.' : 'Off · Add a code from an authenticator app to protect this profile.'}</p>}
      {enabled !== undefined && !action && recovery.length === 0 && <button type="button" className={button} onClick={() => { setMessage(''); setAction(enabled ? 'disable' : 'start'); }}>{enabled ? 'Turn off two-step verification' : 'Set up authenticator'}</button>}
      {action && (
        <form key={action} onSubmit={submit} className="space-y-3">
          {action === 'confirm' && setup && <>
            <p>Scan this QR code with your authenticator app, or enter the setup key manually. Setup expires after 10 minutes.</p>
            <Image src={setup.qrCode} alt="Authenticator setup QR code" width={224} height={224} className="max-w-full rounded-lg" unoptimized />
            <label className="block space-y-1"><span>Manual setup key</span><input className={`${input} font-mono`} readOnly value={setup.secret} onFocus={event => event.currentTarget.select()} /></label>
          </>}
          {action !== 'confirm' && <label className="block space-y-1"><span>Current unlock key</span><input className={input} name="passphrase" type="password" autoComplete="current-password" maxLength={256} required disabled={busy} /></label>}
          {action !== 'start' && <label className="block space-y-1"><span>{action === 'confirm' ? 'Six-digit authenticator code' : 'Authenticator or recovery code'}</span><input className={input} name="code" inputMode={action === 'confirm' ? 'numeric' : undefined} autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} maxLength={action === 'confirm' ? 6 : 64} required disabled={busy} /></label>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={button} disabled={busy}>{busy ? 'Please wait…' : action === 'start' ? 'Continue setup' : action === 'confirm' ? 'Enable two-step verification' : 'Confirm turn off'}</button>
            <button type="button" className={button} disabled={busy} onClick={() => { setAction(null); setSetup(undefined); setMessage(''); }}>Cancel</button>
          </div>
        </form>
      )}
      {recovery.length > 0 && <div className="space-y-2 rounded-xl border border-border/60 p-3">
        <p className="font-semibold">Save your recovery codes</p>
        <p>Each code works once if you lose your authenticator. These codes are shown only now; store them somewhere private.</p>
        <ul className="grid gap-1 font-mono text-xs sm:grid-cols-2">{recovery.map(code => <li key={code}>{code}</li>)}</ul>
        <button type="button" className={button} onClick={() => setRecovery([])}>I saved my recovery codes</button>
      </div>}
      {message && <p className="text-muted-foreground" role="status">{message}</p>}
    </section>
  );
}
