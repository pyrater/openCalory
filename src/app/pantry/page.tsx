'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/shell/app-shell';
import { generateId } from '@/lib/db/opencalory-db';
import { getTodayIsoDate, useLoggerStore } from '@/stores/logger-store';
import { dedupePantry, MEAL_SLOTS, missingIngredients, type MealSlot, type StoragePlace } from '@/lib/pantry/model';
import { dateOffset, mergePlan, readPantry, requestPlanDay, savePantry, type PantryState, type PlanMeal } from '@/lib/pantry/planner';

const field = 'mt-1 block w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-base sm:text-sm';
const button = 'touch-target rounded-full border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50';
const places: StoragePlace[] = ['pantry', 'fridge', 'freezer'];

export default function PantryPage() {
  const [state, setState] = useState<PantryState | null>(null);
  const [text, setText] = useState('');
  const [quantity, setQuantity] = useState('');
  const [place, setPlace] = useState<StoragePlace>('pantry');
  const [editing, setEditing] = useState<string | null>(null);
  const [start, setStart] = useState(getTodayIsoDate);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const load = () => setState(readPantry());
    load();
    window.addEventListener('storage', load);
    return () => { window.removeEventListener('storage', load); request.current?.abort(); };
  }, []);

  function mutate(transform: (current: PantryState) => PantryState) {
    try {
      const next = transform(readPantry());
      savePantry(next);
      setState(next);
      return true;
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save.'); return false; }
  }

  function resetEditor() { setText(''); setQuantity(''); setEditing(null); }

  function addIngredients() {
    const names = (editing ? [text] : text.split(/[,\n]+/)).map(v => v.trim().slice(0, 100)).filter(Boolean).slice(0, 50);
    if (!names.length) return;
    if (mutate(s => ({ ...s, items: dedupePantry([
      ...s.items.filter(item => item.id !== editing),
      ...names.map(name => ({ id: editing ?? generateId(), name, place, quantity: quantity.trim(), updatedAt: Date.now() })),
    ]) }))) resetEditor();
  }

  async function generate(days: string[], onlySlot?: MealSlot) {
    if (request.current || !state || !days.length) return;
    const controller = new AbortController();
    request.current = controller;
    setError('');
    const failed: string[] = [];
    try {
      for (const date of days) {
        if (controller.signal.aborted) break;
        const snapshot = readPantry();
        const slots = onlySlot ? [onlySlot] : MEAL_SLOTS.filter(slot => !snapshot.plan.some(item => item.date === date && item.slot === slot));
        if (!slots.length) continue;
        setProgress(`${date}: Waiting for AI service…`);
        try {
          const meals = await requestPlanDay(date, slots, snapshot, controller.signal, label => setProgress(`${date}: ${label}`));
          if (controller.signal.aborted) break;
          if (!mutate(s => ({ ...s, plan: mergePlan(s.plan, onlySlot ? meals : meals.filter(meal => !s.plan.some(old => old.date === meal.date && old.slot === meal.slot))) }))) break;
        } catch (err) {
          if (controller.signal.aborted) break;
          failed.push(`${date}: ${err instanceof Error ? err.message : 'Could not generate meals.'}`);
        }
      }
    } finally {
      request.current = null;
      setProgress('');
      if (failed.length) setError(failed.join(' · '));
    }
  }

  function review(meal: PlanMeal) {
    const logger = useLoggerStore.getState();
    logger.setActiveDate(meal.date);
    logger.setAiDraft({ imageDataUrl: null, contextPrompt: meal.idea.title, items: meal.idea.items.map(item => ({ ...item, id: generateId(), verifiedSource: null })) });
    logger.openSheet('ai-scan', meal.slot);
  }

  const dates = start ? Array.from({ length: 7 }, (_, i) => dateOffset(start, i)) : [];
  return <AppShell><main className="mx-auto w-full max-w-4xl space-y-5 px-4 pt-6 sm:px-6">
    <header><Link href="/" className="text-sm text-muted-foreground">← Dashboard</Link><h1 className="mt-2 text-2xl font-bold">Pantry &amp; meal plan</h1><p className="text-sm text-muted-foreground">Plan around what you have. Nothing enters the diary until you confirm it.</p></header>
    <section aria-label="Inventory" className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-bold">Inventory</h2>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); addIngredients(); }}>
        <label className="block text-sm font-medium">{editing ? 'Ingredient' : 'Ingredients (one per line or comma-separated)'}<textarea className={field} rows={2} maxLength={2500} value={text} onChange={e => setText(e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium">Quantity (optional)<input className={field} value={quantity} maxLength={50} onChange={e => setQuantity(e.target.value)} /></label>
          <label className="text-sm font-medium">Storage<select className={`${field} capitalize`} value={place} onChange={e => setPlace(e.target.value as StoragePlace)}>{places.map(option => <option key={option}>{option}</option>)}</select></label>
        </div>
        <button className={`${button} bg-foreground text-background`} disabled={!state || !text.trim()}>{editing ? 'Save ingredient' : 'Add ingredients'}</button>
        {editing && <button type="button" className={`${button} ml-2`} onClick={resetEditor}>Cancel edit</button>}
      </form>
      {places.map(location => {
        const items = state?.items.filter(item => item.place === location) ?? [];
        return !!items.length && <div key={location}><h3 className="font-semibold capitalize">{location}</h3><ul className="divide-y divide-border">{items.map(item => <li className="flex flex-wrap items-center gap-2 py-2 text-sm" key={item.id}>
          <span className="mr-auto min-w-0 break-words"><strong>{item.name}</strong>{item.quantity && ` · ${item.quantity}`}</span>
          <button className={button} aria-label={`Edit ${item.name}`} onClick={() => { setEditing(item.id); setText(item.name); setQuantity(item.quantity); setPlace(item.place); }}>Edit</button>
          <button className={button} aria-label={`Remove ${item.name}`} onClick={() => mutate(s => ({ ...s, items: s.items.filter(value => value.id !== item.id) }))}>Remove</button>
        </li>)}</ul></div>;
      })}
    </section>
    <section aria-label="AI meal plan" className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-bold">AI meal plan</h2>
      <label className="block text-sm font-medium">Diet, preferences, and ingredients to avoid<input className={field} maxLength={500} value={state?.preferences ?? ''} disabled={!state} onChange={e => { const preferences = e.target.value; mutate(s => ({ ...s, preferences })); }} /></label>
      <p className="text-xs text-muted-foreground">Generating meals sends inventory, preferences, recipe names, and targets to your configured AI provider. Double-check ingredients for allergies.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm font-medium">Start date<input type="date" className={field} value={start} onChange={e => setStart(e.target.value)} /></label>
        <button className={`${button} bg-foreground text-background`} disabled={!state || !!progress || !dates.length} onClick={() => void generate(dates)}>Plan 7 days</button>
        <button className={button} disabled={!state || !!progress || !dates.length} onClick={() => void generate([start])}>Fill this day</button>
        {progress && <button className={button} onClick={() => request.current?.abort()}>Cancel generation</button>}
      </div>
      {progress && <p role="status" className="text-sm text-muted-foreground">{progress} Completed days stay saved.</p>}
      {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
      {dates.map(date => {
        const meals = MEAL_SLOTS.flatMap(slot => state?.plan.filter(meal => meal.date === date && meal.slot === slot) ?? []);
        return !!meals.length && <section key={date} aria-label={`Plan for ${date}`} className="space-y-2 border-t border-border pt-3"><h3 className="font-semibold">{date}</h3>{meals.map(meal => {
          const gaps = missingIngredients(meal.idea.items.map(item => item.name), state?.items.map(item => item.name) ?? []);
          return <article key={meal.slot} className="space-y-2 rounded-xl border border-border p-3">
            <h4 className="break-words text-sm"><span className="capitalize text-muted-foreground">{meal.slot} · </span><strong>{meal.idea.title}</strong></h4>
            {meal.idea.summary && <p className="break-words text-sm">{meal.idea.summary}</p>}
            <p className="break-words text-sm text-muted-foreground">{meal.idea.items.map(item => `${item.name} (${Math.round(item.grams)} g)`).join(', ')}</p>
            {!!gaps.length && <p className="break-words text-xs text-muted-foreground">Not matched in inventory: {gaps.join(', ')}</p>}
            <div className="flex flex-wrap gap-2"><button className={button} onClick={() => review(meal)}>Review &amp; Log</button><button className={button} disabled={!!progress} onClick={() => void generate([date], meal.slot)}>Regenerate</button><button className={button} onClick={() => mutate(s => ({ ...s, plan: s.plan.filter(item => item.date !== date || item.slot !== meal.slot) }))}>Remove</button></div>
          </article>;
        })}</section>;
      })}
      <p className="text-xs text-muted-foreground">Inventory and plans are stored in this browser for this profile.</p>
    </section>
  </main></AppShell>;
}
