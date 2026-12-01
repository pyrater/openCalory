import { PROFILE_HEADER, type ProfileSummary } from "./profile-contract";
import { isLocalOnlyMode } from '@/lib/config/local-only';

let fixedProfile: ProfileSummary | null = null;
let bound = false;
const LOCK_EVENT = "opencalory:profile-lock";
const CHANNEL = "opencalory-profile-session";

export function bindActiveProfile(profile: ProfileSummary | null): void {
  if (bound && JSON.stringify(fixedProfile) !== JSON.stringify(profile)) {
    notifyProfileSessionChanged();
    return;
  }
  fixedProfile = profile ? Object.freeze({ ...profile }) : null;
  bound = true;
  if (typeof window !== "undefined") {
    try { window.sessionStorage.removeItem("opencalory_profile_locked"); } catch { /* unavailable */ }
  }
}

export function getActiveProfile(): ProfileSummary | null {
  return fixedProfile;
}

export function isProfileDocumentLocked(): boolean {
  if (typeof window === "undefined") return false;
  try { return window.sessionStorage.getItem("opencalory_profile_locked") === "1"; } catch { return false; }
}

export function getBoundProfileStorageId(): string { return fixedProfile ? (fixedProfile.isOwner ? 'owner' : fixedProfile.id) : 'local'; }

export async function profileFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(input, typeof location === "undefined" ? "http://localhost" : location.href);
  const privatePath = url.pathname.startsWith("/api/") && (url.pathname !== "/api/auth/sync-session" || init.method === "DELETE");
  if (isProfileDocumentLocked() && privatePath) throw new Error("Profile session changed; reload required");
  if (!fixedProfile && privatePath && !url.pathname.startsWith('/api/auth/') && isLocalOnlyMode()) {
    return Response.json({ error: 'Disabled in Local-Only mode' }, { status: 403 });
  }
  if (!privatePath || !fixedProfile) return fetch(input, init);
  if (typeof location !== "undefined" && url.origin !== location.origin) throw new Error("Profile requests must be same-origin");
  const headers = new Headers(init.headers);
  headers.set(PROFILE_HEADER, fixedProfile.id);
  const response = await fetch(input, { ...init, headers });
  if ((response.status === 401 && url.pathname !== '/api/auth/profiles') || (response.status === 409 && url.pathname === '/api/auth/sync-session')) lockLocalDocument();
  return response;
}

function lockLocalDocument(): void {
  try { window.sessionStorage.setItem("opencalory_profile_locked", "1"); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(LOCK_EVENT));
}

export function notifyProfileSessionChanged(): void {
  if (typeof window === "undefined") return;
  lockLocalDocument();
  try { localStorage.setItem(CHANNEL, String(Date.now())); } catch { /* storage unavailable */ }
  try { if ("BroadcastChannel" in window) { const channel = new BroadcastChannel(CHANNEL); channel.postMessage("changed"); channel.close(); } } catch { /* unsupported */ }
}

export async function clearActiveBrowserProfile(): Promise<void> {
  const profile = fixedProfile;
  if (!profile) return;
  const { db } = await import("@/lib/db/opencalory-db");
  db.close();
  notifyProfileSessionChanged();
  const prefix = profile.isOwner ? "" : `opencalory_profile_${profile.id}_`;
  for (const key of ["opencalory_central_migrated_v1", "opencalory_dirty_sync", "opencalory_pending_replace_sync"]) {
    try { localStorage.removeItem(prefix + key); } catch { /* storage unavailable */ }
  }
  const { QUICK_ADD_DRAFT_KEY, RECIPE_DRAFT_KEY, profileDraftKey } = await import("@/lib/db/profile-drafts");
  const { PANTRY_STORAGE_KEY } = await import("@/lib/pantry/model");
  try { localStorage.removeItem(`${PANTRY_STORAGE_KEY}:${getBoundProfileStorageId()}`); } catch { /* storage unavailable */ }
  for (const key of [QUICK_ADD_DRAFT_KEY, RECIPE_DRAFT_KEY, 'nachofit_rest_timer']) {
    try { localStorage.removeItem(profileDraftKey(key, profile.isOwner ? 'owner' : profile.id)); } catch { /* storage unavailable */ }
  }
  const { db: trainingDb } = await import("@/lib/training/training-db");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all([db.delete(), trainingDb.delete()]),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Browser database deletion blocked')), 1500); }),
    ]);
  } finally { clearTimeout(timer); }
}

export function profileSessionLockedEvent(): string { return LOCK_EVENT; }

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => { if (event.key === CHANNEL) lockLocalDocument(); });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) void fetch("/api/auth/sync-session", { cache: "no-store" }).then(async (r) => {
      if (!r.ok) { notifyProfileSessionChanged(); return; }
      const data = await r.json();
      if (data.profileMode && (!data.authenticated || data.profile?.id !== fixedProfile?.id)) notifyProfileSessionChanged();
    }).catch(notifyProfileSessionChanged);
  });
  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && fixedProfile) {
      void fetch("/api/auth/sync-session", { cache: "no-store" }).then(async (r) => {
        if (!r.ok) { notifyProfileSessionChanged(); return; }
        const data = await r.json();
        if (!data.profileMode || !data.authenticated || data.profile?.id !== fixedProfile?.id) notifyProfileSessionChanged();
      }).catch(notifyProfileSessionChanged);
    }
  });
  if ("BroadcastChannel" in window) {
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = () => lockLocalDocument();
  }
}
