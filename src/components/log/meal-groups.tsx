'use client';

import { useId, type ReactNode } from 'react';
import { AnimatePresence } from 'motion/react';
import { Plus, Share2 } from 'lucide-react';
import type { FoodLogEntry } from '@/types/nutrition';

import { MEAL_CATEGORIES, mealCategory } from '@/lib/nutrition/meal-category';

const fieldLabel = 'grid min-w-0 content-start gap-1 text-xs font-semibold text-foreground';
const fieldControl = 'block min-h-11 w-full min-w-0 rounded-xl border border-border bg-surface-sub px-2 py-1.5 text-base font-medium text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:px-3 sm:text-sm';

export function MealCategorySelect({ value, onChange, auto = false, inDateRow = false }: {
  value: string;
  onChange: (value: string) => void;
  auto?: boolean;
  inDateRow?: boolean;
}) {
  const labelId = useId();
  return (
    <label className={inDateRow ? fieldLabel : 'flex shrink-0 items-center justify-between gap-3 rounded-xl border border-border bg-surface-sub px-3 py-1.5 text-xs font-semibold text-foreground'}>
      <span id={labelId}>Meal category</span>
      <select aria-labelledby={labelId} value={mealCategory(value)} onChange={e => onChange(e.target.value)}
        className={inDateRow ? fieldControl : 'min-h-9 rounded-lg border border-border bg-card px-2 py-1 text-base font-medium text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:text-sm'}>
        <option value="log">{auto ? 'Auto' : 'Unassigned'}</option>
        {MEAL_CATEGORIES.map(meal => <option key={meal.id} value={meal.id}>{meal.label}</option>)}
      </select>
    </label>
  );
}

export function LogDateAndCategory({ date, onDateChange, category, onCategoryChange }: {
  date: string;
  onDateChange: (value: string) => void;
  category: string;
  onCategoryChange: (value: string) => void;
}) {
  return (
    <div className="grid shrink-0 grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-2 sm:gap-3" role="group" aria-label="Log details" data-log-details>
      <label className={fieldLabel}>
        <span>Log date</span>
        <input type="date" value={date} onChange={(event) => onDateChange(event.target.value)} className={`${fieldControl} tabular-nums`} />
      </label>
      <MealCategorySelect value={category} onChange={onCategoryChange} auto inDateRow />
    </div>
  );
}

export function MealGroups({ entries, onAdd, onShare, renderEntry }: {
  entries: readonly FoodLogEntry[];
  onAdd?: (meal: string) => void;
  onShare?: (entries: readonly FoodLogEntry[]) => void;
  renderEntry: (entry: FoodLogEntry, index: number) => ReactNode;
}) {
  const id = useId();
  const buckets = new Map<string, { entries: FoodLogEntry[]; calories: number }>();
  for (const entry of entries) {
    const key = mealCategory(entry.mealSlot);
    const bucket = buckets.get(key) ?? { entries: [], calories: 0 };
    bucket.entries.push(entry);
    bucket.calories += Number(entry.nutritionSnapshot?.calories) || 0;
    buckets.set(key, bucket);
  }
  const groups = buckets.has('log') ? [...MEAL_CATEGORIES, { id: 'log', label: 'Unassigned' }] : MEAL_CATEGORIES;

  return (
    <div className="space-y-2">
      {groups.map(meal => {
        const bucket = buckets.get(meal.id);
        const heading = `${id}-${meal.id}`;
        return (
          <section key={meal.id} aria-labelledby={heading} className="overflow-hidden rounded-2xl border border-border/50 bg-card">
            <div className="flex min-h-11 items-center gap-3 bg-surface-sub/40 pl-4 pr-2">
              <h3 id={heading} className="flex-1 text-xs font-semibold text-foreground">{meal.label}</h3>
              <span className="text-xs font-semibold tabular-nums text-[var(--macro-calories)]">{Math.round(bucket?.calories ?? 0).toLocaleString()} kcal total</span>
              {onShare && bucket && (
                <button type="button" aria-label={`Share ${meal.label}`} title={`Share ${meal.label}`} onClick={() => onShare(bucket.entries)}
                  className="touch-target grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-sub hover:text-foreground">
                  <Share2 className="size-4" aria-hidden="true" />
                </button>
              )}
              {onAdd && meal.id !== 'log' && (
                <button type="button" aria-label={`Add food to ${meal.label}`} onClick={() => onAdd(meal.id)}
                  className="touch-target grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-sub hover:text-foreground">
                  <Plus className="size-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <ul hidden={!bucket?.entries.length} className="divide-y divide-border/60 border-t border-border/50">
              <AnimatePresence initial={false}>{bucket?.entries.map(renderEntry)}</AnimatePresence>
            </ul>
          </section>
        );
      })}
    </div>
  );
}
