'use client';

import { useRef, useState, useSyncExternalStore } from 'react';
import { Link2 } from 'lucide-react';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { MealCategorySelect } from './meal-groups';
import { db } from '@/lib/db/opencalory-db';
import { isProfileDocumentLocked } from '@/lib/auth/profile-client';
import { createMealShareHash, importSharedMeal, isMealShareHash, readMealShare, type SharedMeal } from '@/lib/nutrition/meal-share';
import { getTodayIsoDate, useLoggerStore } from '@/stores/logger-store';
import type { FoodLogEntry } from '@/types/nutrition';

const primary = 'touch-target w-full min-h-11 rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-50';
const field = 'min-h-11 w-full min-w-0 rounded-xl border border-border bg-surface-sub px-3 py-2 text-base sm:text-sm';

export function ShareMealSheet({ entries, onClose }: { entries: readonly FoodLogEntry[]; onClose: () => void }) {
  const [status, setStatus] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const [{ link, error }] = useState(() => {
    try {
      if (isProfileDocumentLocked()) throw new Error('Sign in again before sharing food.');
      return { link: `${window.location.origin}/log${createMealShareHash(entries)}`, error: '' };
    } catch (err) { return { link: '', error: err instanceof Error ? err.message : 'Could not create a share link.' }; }
  });

  async function copy() {
    if (isProfileDocumentLocked()) { onClose(); return; }
    try {
      await navigator.clipboard.writeText(link);
      setStatus('Link copied. Paste it into a message.');
    } catch {
      input.current?.focus();
      input.current?.select();
      setStatus('Could not copy automatically. Copy the selected link.');
    }
  }

  return (
    <BottomSheet open solid onClose={onClose} title={entries.length === 1 ? 'Share food' : 'Share meal'} icon={<Link2 className="size-4" />}
      footer={link && <button type="button" className={primary} onClick={() => void copy()}>Copy link</button>}>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Anyone with this link can read the selected food names, portions, and nutrition. Your notes and the rest of your diary are not included. Only send it to someone you trust.</p>
          <p className="text-sm font-medium break-words">{entries.length === 1 ? entries[0].name : `${entries.length} foods selected`}</p>
          <label className="block space-y-1 text-sm font-medium">Share link<input className={field} ref={input} readOnly value={link} onFocus={(event) => event.currentTarget.select()} /></label>
          <p role="status" className="text-sm text-muted-foreground">{status}</p>
        </div>
      )}
    </BottomSheet>
  );
}

function subscribeHash(callback: () => void) {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}

function clearMealHash() {
  const previous = window.location.href;
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL: previous, newURL: window.location.href }));
}

function ImportMealSheet({ meal }: { meal: SharedMeal }) {
  const [date, setDate] = useState(getTodayIsoDate);
  const [category, setCategory] = useState<string>(meal.category);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState('');
  const calories = meal.entries.reduce((total, entry) => total + entry.nutritionSnapshot.calories, 0);

  async function save() {
    if (saving.current || !date) return;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const ids = await importSharedMeal(meal, date, category);
      const store = useLoggerStore.getState();
      store.setActiveDate(date);
      store.showUndoToast({
        message: `Added ${ids.length} shared ${ids.length === 1 ? 'food' : 'foods'} to your log`,
        onUndo: async () => {
          await db.transaction('rw', db.foodLogs, async () => {
            if (isProfileDocumentLocked()) throw new Error('Profile changed. Sign in again before editing your log.');
            await db.foodLogs.bulkDelete(ids);
          });
        },
      });
      clearMealHash();
    } catch {
      setError('Could not add these foods. Check the date, or sign in again if your profile changed.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <BottomSheet open solid onClose={() => { if (!saving.current) clearMealHash(); }} title="Review shared meal" icon={<Link2 className="size-4" />}
      subtitle={`${meal.entries.length} ${meal.entries.length === 1 ? 'food' : 'foods'} · ${Math.round(calories).toLocaleString()} kcal`}
      footer={<button type="submit" form="shared-meal-import" className={primary} disabled={busy || !date}>{busy ? 'Adding…' : 'Add to my Food Log'}</button>}>
      <form id="shared-meal-import" className="space-y-3" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <p className="text-sm text-muted-foreground">Review the shared portions and nutrition. Nothing is added until you confirm.</p>
        <fieldset disabled={busy} className="space-y-2">
          <label className="block space-y-1 text-sm font-medium">Log date<input type="date" value={date} required className={field} onChange={(event) => setDate(event.target.value)} /></label>
          <MealCategorySelect value={category} onChange={setCategory} />
        </fieldset>
        <ul className="divide-y divide-border rounded-xl border border-border px-3">
          {meal.entries.map(({ name, amount, unit, nutritionSnapshot: n }, index) => (
            <li key={index} className="flex justify-between gap-3 py-2.5 text-sm">
              <div className="min-w-0 break-words"><p className="font-semibold">{name}</p><p className="text-xs text-muted-foreground">{amount} {unit}</p></div>
              <div className="shrink-0 text-right tabular-nums"><p>{Math.round(n.calories)} kcal</p><p className="text-xs text-muted-foreground">{Math.round(n.protein)}P · {Math.round(n.carbs)}C · {Math.round(n.fat)}F</p></div>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
    </BottomSheet>
  );
}

export function SharedMealLink() {
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => '');
  const locked = useLoggerStore((store) => store.syncAuthLocked);
  if (locked || !isMealShareHash(hash)) return null;
  const meal = readMealShare(hash);
  return meal ? <ImportMealSheet key={hash} meal={meal} /> : (
    <BottomSheet open solid title="Shared meal unavailable" onClose={clearMealHash}>
      <p className="pb-3 text-sm text-muted-foreground">This link is incomplete or invalid. Ask the sender to copy and send it again.</p>
    </BottomSheet>
  );
}
