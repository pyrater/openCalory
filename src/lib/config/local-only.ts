import * as React from 'react';

const LOCAL_ONLY_STORAGE_KEY = 'opencalory_local_only_v1';
const ALLOW_ONLINE_FOOD_SEARCH_KEY = 'opencalory_local_only_online_search_v1';

let serverLocalOnlyFlag = false;

type Listener = () => void;
const listeners = new Set<Listener>();
let storageListenerAttached = false;

interface LocalOnlySnapshot {
  isLocalOnly: boolean;
  isLockedByServer: boolean;
  allowOnlineFoodSearch: boolean;
}

const SERVER_SNAPSHOT_DEFAULT: LocalOnlySnapshot = {
  isLocalOnly: false,
  isLockedByServer: false,
  allowOnlineFoodSearch: true,
};

let cachedSnapshot: LocalOnlySnapshot = SERVER_SNAPSHOT_DEFAULT;

function parseBoolEnv(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
}

function safeGetLocalStorage(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetLocalStorage(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

function safeRemoveLocalStorage(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function handleStorageEvent(event: StorageEvent): void {
  if (
    event.key === null ||
    event.key === LOCAL_ONLY_STORAGE_KEY ||
    event.key === ALLOW_ONLINE_FOOD_SEARCH_KEY
  ) {
    notifyListeners();
  }
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  if (
    typeof window !== 'undefined' &&
    !storageListenerAttached &&
    typeof window.addEventListener === 'function'
  ) {
    window.addEventListener('storage', handleStorageEvent);
    storageListenerAttached = true;
  }
  return () => {
    listeners.delete(listener);
    if (
      listeners.size === 0 &&
      storageListenerAttached &&
      typeof window !== 'undefined' &&
      typeof window.removeEventListener === 'function'
    ) {
      window.removeEventListener('storage', handleStorageEvent);
      storageListenerAttached = false;
    }
  };
}

/**
 * Server-safe check for runtime `LOCAL_ONLY` or build-time `NEXT_PUBLIC_LOCAL_ONLY`.
 * Safe to call inside API Route Handlers and Server Components (`RootLayout`).
 */
export function isServerLocalOnlyEnv(): boolean {
  return (
    parseBoolEnv(process.env.LOCAL_ONLY) ||
    parseBoolEnv(process.env.NEXT_PUBLIC_LOCAL_ONLY)
  );
}

/**
 * Hydrates the runtime server-enforced Local-Only flag from `<RuntimeConfigProvider>`.
 */
export function setServerLocalOnlyFlag(
  enabled: boolean,
  options?: { silent?: boolean }
): void {
  const next = Boolean(enabled);
  if (serverLocalOnlyFlag === next) return;
  serverLocalOnlyFlag = next;
  if (!options?.silent) {
    notifyListeners();
  }
}

/**
 * Returns true if Local-Only mode is enforced by the server runtime or build-time env.
 */
export function isEnvLocalOnly(): boolean {
  return (
    serverLocalOnlyFlag ||
    parseBoolEnv(process.env.NEXT_PUBLIC_LOCAL_ONLY) ||
    parseBoolEnv(process.env.LOCAL_ONLY)
  );
}

/**
 * Returns true if the user has opted into Local-Only mode in this browser.
 */
export function isUserLocalOnly(): boolean {
  if (isHouseholdProfileSelected()) return false;
  return safeGetLocalStorage(LOCAL_ONLY_STORAGE_KEY) === '1';
}

function isHouseholdProfileSelected(): boolean {
  return safeGetLocalStorage('opencalory_profile_mode') === '1';
}

/**
 * Returns true whenever Local-Only mode is active (via server env or user preference).
 */
export function isLocalOnlyMode(): boolean {
  return isEnvLocalOnly() || isUserLocalOnly();
}

/**
 * Persists the user's Local-Only mode preference and notifies reactive subscribers.
 */
export function setUserLocalOnly(enabled: boolean): void {
  // A household browser must remain attached to its server-verified profile.
  // Local-Only is a single-owner workflow and cannot override profile binding.
  if (enabled && isHouseholdProfileSelected()) return;
  if (enabled) {
    safeSetLocalStorage(LOCAL_ONLY_STORAGE_KEY, '1');
  } else {
    safeRemoveLocalStorage(LOCAL_ONLY_STORAGE_KEY);
  }
  notifyListeners();
}

function getAllowOnlineFoodSearchPreference(): boolean {
  return safeGetLocalStorage(ALLOW_ONLINE_FOOD_SEARCH_KEY) === '1';
}

/**
 * Returns whether online food/barcode lookups are permitted.
 * Outside Local-Only mode this is always true; inside Local-Only mode it defaults to false
 * unless the user explicitly enables it.
 */
export function isOnlineFoodSearchAllowed(): boolean {
  if (isEnvLocalOnly()) return false;
  if (!isLocalOnlyMode()) {
    return true;
  }
  return getAllowOnlineFoodSearchPreference();
}

/**
 * Persists whether online food/barcode lookups are allowed while Local-Only mode is active.
 */
export function setAllowOnlineFoodSearchInLocalOnly(allowed: boolean): void {
  if (allowed) {
    safeSetLocalStorage(ALLOW_ONLINE_FOOD_SEARCH_KEY, '1');
  } else {
    safeRemoveLocalStorage(ALLOW_ONLINE_FOOD_SEARCH_KEY);
  }
  notifyListeners();
}

function getSnapshot(): LocalOnlySnapshot {
  const isLockedByServer = isEnvLocalOnly();
  const isLocalOnly = isLockedByServer || isUserLocalOnly();
  const allowOnlineFoodSearch = isLockedByServer ? false : isLocalOnly
    ? getAllowOnlineFoodSearchPreference()
    : true;

  if (
    cachedSnapshot.isLocalOnly === isLocalOnly &&
    cachedSnapshot.isLockedByServer === isLockedByServer &&
    cachedSnapshot.allowOnlineFoodSearch === allowOnlineFoodSearch
  ) {
    return cachedSnapshot;
  }

  cachedSnapshot = {
    isLocalOnly,
    isLockedByServer,
    allowOnlineFoodSearch,
  };
  return cachedSnapshot;
}

function getServerSnapshot(): LocalOnlySnapshot {
  // Server-only runtime env is passed to AppBootGate and applied before routes mount.
  // A neutral snapshot keeps server HTML and browser hydration identical.
  return SERVER_SNAPSHOT_DEFAULT;
}

export interface LocalOnlyConfigState {
  isLocalOnly: boolean;
  isLockedByServer: boolean;
  allowOnlineFoodSearch: boolean;
  setLocalOnly: (v: boolean) => void;
  setAllowOnlineFoodSearch: (v: boolean) => void;
}

/**
 * Reactive hook for Local-Only mode configuration backed by `useSyncExternalStore`.
 */
export function useLocalOnlyConfig(): LocalOnlyConfigState {
  const snapshot = React.useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  return {
    isLocalOnly: snapshot.isLocalOnly,
    isLockedByServer: snapshot.isLockedByServer,
    allowOnlineFoodSearch: snapshot.allowOnlineFoodSearch,
    setLocalOnly: setUserLocalOnly,
    setAllowOnlineFoodSearch: setAllowOnlineFoodSearchInLocalOnly,
  };
}
