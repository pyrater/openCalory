"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { getActiveProfile, isProfileDocumentLocked, profileFetch } from "@/lib/auth/profile-client";

const endpoint = "/api/weight/garmin/personal";
type Status = { connected: boolean; lastSyncedAt: string | null };

export function GarminPersonalSettings({ profileId }: { profileId: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    void profileFetch(endpoint, { signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!abort.signal.aborted) setStatus(data);
    }).catch(() => { if (!abort.signal.aborted) setError("Could not check the Garmin connection. Reload Settings to try again."); });
    return () => abort.abort();
  }, [profileId]);

  async function change(action: "save" | "sync" | "disconnect", event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy || isProfileDocumentLocked() || getActiveProfile()?.id !== profileId) return;
    if (action === "disconnect" && !window.confirm("Remove the saved Garmin key? Imported weights will stay in your diary.")) return;
    const form = event?.currentTarget;
    const body = action === "save" && form ? { action, key: new FormData(form).get("personal-key") } : { action };
    form?.reset();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await profileFetch(endpoint, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const data = await response.json();
      if (isProfileDocumentLocked() || getActiveProfile()?.id !== profileId) return;
      if (!response.ok) { setError(data.error ?? "Could not update Garmin sync."); return; }
      setStatus(data);
      setNotice(action === "save" ? "Key saved. Select Sync now to import your Garmin weight history."
        : action === "disconnect" ? "Garmin Personal API disconnected."
          : `Sync complete · ${data.imported} new ${data.imported === 1 ? "weigh-in" : "weigh-ins"}.`);
    } catch { setError("Could not update Garmin sync. Try again."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-3">
    <p className="text-xs text-muted-foreground">Use a Personal API key from your own Garmin Connect account. Select Sync now to import your available weight history. After the first successful sync, your self-hosted server automatically imports new weigh-ins about once a day while it stays running.</p>
    {status && <>
      <form className="space-y-2" method="post" autoComplete="off" onSubmit={event => void change("save", event)}>
        <label htmlFor="garmin-personal-key" className="block text-sm font-medium">Garmin Personal API key</label>
        <input id="garmin-personal-key" name="personal-key" type="password" autoComplete="off" spellCheck={false} required maxLength={4096} className="w-full rounded border border-border bg-background p-2 text-sm" />
        <Button type="submit" variant="outline" disabled={busy}>{status.connected ? "Replace Garmin key" : "Save Garmin key"}</Button>
      </form>
      {status.connected && <>
        <p className="text-xs text-muted-foreground">{status.lastSyncedAt ? `Last successful sync: ${new Date(status.lastSyncedAt).toLocaleString()}` : "Key saved · no successful sync yet"}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => void change("sync")}>Sync now</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void change("disconnect")}>Remove Garmin key</Button>
        </div>
      </>}
    </>}
    {notice && <p className="text-sm" role="status">{notice}</p>}
    {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
  </div>;
}
