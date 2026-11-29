"use client";

import { useEffect, useState } from "react";
import { Scale } from "lucide-react";
import { getActiveProfile, isProfileDocumentLocked, profileFetch, profileSessionLockedEvent } from "@/lib/auth/profile-client";
import { Button } from "@/components/ui/button";

type Status = { configured: boolean; lastSyncedAt: string | null };
const endpoint = "/api/weight/garmin";

export function GarminSyncCard() {
  const profile = getActiveProfile();
  const [status, setStatus] = useState<Status | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    const lock = () => { abort.abort(); setLocked(true); setKey(""); };
    async function refresh() {
      try {
        const response = await profileFetch(endpoint, { signal: abort.signal });
        if (!response.ok) throw new Error();
        const value = await response.json();
        if (!abort.signal.aborted) { setStatus(value); setError(""); }
      } catch { if (!abort.signal.aborted) setError("Could not check Garmin sync. Reload Settings to try again."); }
    }
    if (profile) void refresh();
    window.addEventListener(profileSessionLockedEvent(), lock);
    return () => { abort.abort(); window.removeEventListener(profileSessionLockedEvent(), lock); };
  }, [profile]);

  async function change(action: "rotate" | "disconnect") {
    if (!profile || locked || busy) return;
    if (status?.configured && !window.confirm(action === "rotate"
      ? "Replace the Garmin key? The current connector will stop syncing until you give it the new key."
      : "Disconnect Garmin sync? Existing weigh-ins will stay in your diary.")) return;
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      const response = await profileFetch(endpoint, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }),
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (isProfileDocumentLocked() || getActiveProfile()?.id !== profile.id) return;
      setStatus(previous => ({ configured: data.configured, lastSyncedAt: data.configured ? previous?.lastSyncedAt ?? null : null }));
      setKey(data.key ?? "");
    } catch { setError("Could not update Garmin sync. Try again."); }
    finally { setBusy(false); }
  }

  return (
    <section className="bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-3" aria-labelledby="garmin-heading">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 shrink-0 rounded-full liquid-pill-glass grid place-items-center">
          <Scale className="w-4 h-4" aria-hidden="true" />
        </div>
        <h2 id="garmin-heading" className="text-base font-bold tracking-tight">Garmin scale sync</h2>
      </div>
      {!profile || locked ? <p className="text-xs text-muted-foreground">Sign in to a household profile to set up Garmin sync.</p> : <>
        <p className="text-xs text-muted-foreground">Each person uses their own Garmin Connect account and their own openCalory sync key. Check that the scale shows your initials before stepping off.</p>
        <p className="text-sm" role="status">{status?.lastSyncedAt ? `Last successful sync: ${new Date(status.lastSyncedAt).toLocaleString()}` : status?.configured ? "Key ready · waiting for the connector" : status ? "Not connected" : error ? "Status unavailable" : "Checking sync status…"}</p>
        {status && <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void change("rotate")}>{status.configured ? "Replace sync key" : "Generate sync key"}</Button>
          {status.configured && <Button type="button" variant="outline" disabled={busy} onClick={() => void change("disconnect")}>Disconnect</Button>}
        </div>}
        {key && <div className="space-y-2 rounded-xl border border-border p-3">
          <p className="text-xs text-muted-foreground">Paste this into the Garmin connector when prompted. It can’t be shown again after you leave Settings.</p>
          <input className="w-full rounded border border-border bg-background p-2 font-mono text-xs" aria-label="New Garmin sync key" readOnly value={key} />
          <Button type="button" variant="outline" onClick={async () => {
            try { await navigator.clipboard.writeText(key); setCopied(true); }
            catch { setError("Clipboard unavailable. Select and copy the key manually."); }
          }}>{copied ? "Copied" : "Copy key"}</Button>
        </div>}
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium text-foreground">Connector setup</summary>
          <p className="mt-2">On an always-on computer, install the connector from this app’s source checkout. Follow <code>docs/garmin-scale.md</code> to sign in to Garmin Connect, paste this profile’s key, and schedule automatic imports. No Garmin password is sent to openCalory.</p>
        </details>
      </>}
    </section>
  );
}
