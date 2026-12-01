'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import { AppShell } from '@/components/shell/app-shell';
import { getBoundProfileStorageId, isProfileDocumentLocked, profileSessionLockedEvent } from '@/lib/auth/profile-client';
import { addDaysIso } from '@/lib/training/weekdays';
import { getTodayIsoDate } from '@/stores/logger-store';
import { MAX_REPORT_DAYS, REPORT_NUTRIENTS, reportDates, reportSections, type NutritionReport, type ReportNutrient } from '@/lib/nutrition/nutrition-report';
import { readNutritionReport, type ReportOptions } from '@/lib/nutrition/nutrition-report-data';
import { createNutritionPdf } from '@/lib/nutrition/nutrition-report-pdf';

const action = 'touch-target inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:opacity-50';
const field = 'block w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-base';
const detailOptions = { diary: 'Food diary', weight: 'Weight', workouts: 'Workouts' } as const;

export default function NutritionReportPage() {
  const [options, setOptions] = useState<ReportOptions>(() => {
    const end = getTodayIsoDate();
    return { range: { start: addDaysIso(end, -6), end }, nutrients: ['fiber', 'sodiumMg'], diary: false, weight: false, workouts: false };
  });
  const [preview, setPreview] = useState<NutritionReport | null>(null);
  const [busy, setBusy] = useState<'preview' | 'pdf' | null>(null);
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    const lock = () => { setLocked(true); setPreview(null); };
    const event = profileSessionLockedEvent();
    window.addEventListener(event, lock);
    return () => window.removeEventListener(event, lock);
  }, []);

  function change(next: ReportOptions) {
    setOptions(next);
    setPreview(null);
    setError('');
  }

  async function showPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || locked || isProfileDocumentLocked()) return;
    setPreview(null);
    setError('');
    if (!reportDates(options.range)) {
      setError(`Choose a valid start and end date, up to ${MAX_REPORT_DAYS} days inclusive.`);
      return;
    }
    setBusy('preview');
    try { setPreview(await readNutritionReport(options)); }
    catch { setError('Could not read the report from this browser. Please try again.'); }
    finally { setBusy(null); }
  }

  async function download() {
    if (!preview || busy || locked || isProfileDocumentLocked()) return;
    const profile = getBoundProfileStorageId();
    setBusy('pdf');
    setError('');
    try {
      const file = await createNutritionPdf(preview);
      if (isProfileDocumentLocked() || getBoundProfileStorageId() !== profile) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `nutrition-report-${preview.range.start}-to-${preview.range.end}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch { setError('Could not create the PDF. Your report preview is still available.'); }
    finally { setBusy(null); }
  }

  return <AppShell>
    <main className="mx-auto flex w-full min-w-0 max-w-4xl flex-col gap-4 px-4 pt-4 pb-8 sm:px-6 sm:pt-6">
      <header className="space-y-2">
        <Link href="/trends" className="touch-target inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" aria-hidden="true" /> Trends</Link>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Nutrition Report</h1>
        <p className="text-sm text-muted-foreground">Choose the dates and details to include. The preview and PDF are generated in this browser, without uploading or sharing your report.</p>
      </header>
      {locked ? <p role="alert">Your profile session changed. Reload to continue.</p> : <>
        <form onSubmit={showPreview} className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
          <fieldset disabled={busy !== null} className="min-w-0 space-y-4 disabled:opacity-65">
            <legend className="mb-2 text-base font-semibold">Report settings</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {(['start', 'end'] as const).map(key => <label key={key} className="min-w-0 space-y-1.5 text-sm font-medium">
                <span>{key === 'start' ? 'Start date' : 'End date'}</span>
                <input type="date" required value={options.range[key]} onChange={event => change({ ...options, range: { ...options.range, [key]: event.target.value } })} className={field} />
              </label>)}
            </div>
            <fieldset className="min-w-0">
              <legend className="mb-1 text-sm font-semibold">Nutrient summaries</legend>
              <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-4">
                {(Object.entries(REPORT_NUTRIENTS) as [ReportNutrient, readonly [string, string]][]).map(([key, [label]]) => <label key={key} className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" checked={options.nutrients.includes(key)} onChange={event => change({ ...options, nutrients: event.target.checked ? [...options.nutrients, key] : options.nutrients.filter(item => item !== key) })} className="size-4 shrink-0 accent-primary" /> {label}
                </label>)}
              </div>
            </fieldset>
            <fieldset className="min-w-0">
              <legend className="mb-1 text-sm font-semibold">Optional details</legend>
              <div className="flex flex-wrap gap-x-5">
                {(Object.keys(detailOptions) as (keyof typeof detailOptions)[]).map(key => <label key={key} className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" checked={options[key]} onChange={event => change({ ...options, [key]: event.target.checked })} className="size-4 accent-primary" /> {detailOptions[key]}
                </label>)}
              </div>
              <p className="text-xs text-muted-foreground">Workout details include completed sessions and workout history available on this device.</p>
            </fieldset>
            <button type="submit" className={action}>{busy === 'preview' ? 'Preparing…' : 'Preview report'}</button>
          </fieldset>
        </form>
        {error && <p role="alert" className="rounded-xl border border-border p-3 text-sm">{error}</p>}
        {preview && <section aria-label="Report preview" className="min-w-0 space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-muted-foreground" role="status">Report preview ready</p>
            <button type="button" onClick={download} disabled={busy !== null} className={action}>
              <Download className="size-4" aria-hidden="true" /> {busy === 'pdf' ? 'Creating PDF…' : 'Download PDF'}
            </button>
          </div>
          <article aria-label="Nutrition report contents" className="space-y-5">
            <header className="space-y-1">
              <h2 className="text-xl font-bold">{preview.title}</h2>
              <p className="text-sm tabular-nums">{preview.period}</p>
              <p className="text-sm text-muted-foreground">{preview.coverage}</p>
            </header>
            {reportSections(preview).map(section => <section key={section.title} className="space-y-2">
              <h3 className="border-b border-border pb-2 font-semibold">{section.title}</h3>
              <dl className="space-y-2">
                {section.rows.map(({ label, lines }, index) => <div key={`${label}-${index}`} className="grid min-w-0 gap-0.5 px-2 py-1 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-2">
                  <dt className="text-sm font-semibold tabular-nums">{label}</dt>
                  {lines.map((line, item) => <dd key={item} className="min-w-0 text-sm text-muted-foreground wrap-anywhere tabular-nums sm:col-start-2">{line}</dd>)}
                </div>)}
              </dl>
            </section>)}
          </article>
        </section>}
      </>}
    </main>
  </AppShell>;
}
