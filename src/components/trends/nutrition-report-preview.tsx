import { reportNumber, type NutritionReport } from '@/lib/nutrition/nutrition-report';
import { ENERGY_KEY, MACRO_KEY, NUTRIENT_KEY, REPORT_METHODS, energyChart, macroChart, macroMix, reportMetrics } from '@/lib/nutrition/nutrition-report-visuals';

const panel = 'min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5';
const caption = 'text-sm leading-relaxed text-muted-foreground';

function Chart({ svg, alt, className }: { svg: string; alt: string; className: string }) {
  // The same locally generated vector artwork is embedded directly in the PDF.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={className} alt={alt} src={`data:image/svg+xml,${encodeURIComponent(svg)}`} />;
}

export function NutritionReportPreview({ report }: { report: NutritionReport }) {
  const { analysis, nutrients, days } = report;
  const energy = energyChart(report), macro = macroChart(report);
  return <article aria-label="Nutrition report contents" className="space-y-4">
    <header className="rounded-2xl bg-[#18312f] p-5 text-[#f5f8f6] sm:p-7">
      <p className="text-xs font-semibold uppercase tracking-[.16em] text-[#a8d9c9]">openCalory / Diary analysis</p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight">{report.title}</h2>
      <p className="mt-2 text-sm tabular-nums text-[#d1e4dc]">{report.period} · {report.coverage}</p>
    </header>
    <dl className="grid gap-2 sm:grid-cols-3">
      {reportMetrics(report).map(({ label, value, detail }) => <div className={panel} key={label}>
        <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
        <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
        <dd className="mt-1 text-xs text-muted-foreground">{detail}</dd>
      </div>)}
    </dl>
    {!analysis.average && <p className={panel}>No food entries in this period. Add diary entries or choose another date range to see intake patterns.</p>}
    {analysis.average && <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
      <figure className={panel}>
        <h3 className="mb-3 text-lg font-semibold">Energy over time</h3>
        {energy && <Chart svg={energy} alt={`Daily logged calories, averaging ${reportNumber(analysis.average.calories)} kcal. Exact values are in Daily records.`} className="w-full" />}
        <figcaption className={`${caption} mt-3`}>{ENERGY_KEY}</figcaption>
      </figure>
      <figure className={panel}>
        <h3 className="mb-3 text-lg font-semibold">Macro energy split</h3>
        {macro ? <div className="flex flex-wrap items-center gap-4">
          <Chart svg={macro} alt="Donut chart of estimated macro energy shares, listed alongside." className="size-[104px] shrink-0 rounded-lg" />
          <dl className="min-w-0 flex-1 space-y-2 text-sm">
            {macroMix(report).map(({ label, color, share, grams }) => <div key={label} className="flex flex-wrap justify-between gap-x-2 tabular-nums">
              <dt className="flex items-center gap-2"><span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: color }} />{label}</dt>
              <dd className="font-semibold">{reportNumber(share ?? 0)}% <span className="font-normal text-muted-foreground">· {reportNumber(grams ?? 0)} g</span></dd>
            </div>)}
          </dl>
        </div> : <p className={caption}>No nonzero macro energy recorded.</p>}
        <figcaption className={`${caption} mt-3`}>{MACRO_KEY}</figcaption>
      </figure>
    </div>}
    {nutrients.length > 0 && <section className={panel}>
      <h3 className="text-lg font-semibold">Nutrient intake &amp; data coverage</h3>
      <p className={`${caption} mt-1`}>{NUTRIENT_KEY}</p>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        {nutrients.map(nutrient => <div key={nutrient.label} className="min-w-0 border-t border-border pt-3">
          <dt className="font-semibold">{nutrient.label}</dt>
          <dd className="mt-1 text-sm tabular-nums">{nutrient.average === null ? 'No nutrient data' : `${reportNumber(nutrient.average)} ${nutrient.unit}/day · ${nutrient.days} ${nutrient.days === 1 ? 'day' : 'days'} with data`}</dd>
          <dd className="mt-2 text-xs tabular-nums text-muted-foreground">
            <div aria-hidden="true" className="mb-1.5 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-[#21867a]" style={{ width: `${analysis.entries ? 100 * nutrient.entries / analysis.entries : 0}%` }} /></div>
            {nutrient.entries} of {analysis.entries} entries have data
          </dd>
        </div>)}
      </dl>
    </section>}
    <section className={panel}>
      <h3 className="text-lg font-semibold">How to read this report</h3>
      <ul className={`${caption} mt-2 list-disc space-y-1.5 pl-5`}>{REPORT_METHODS.map(note => <li key={note}>{note}</li>)}</ul>
    </section>
    <details className={panel}>
      <summary className="cursor-pointer font-semibold">Daily records <span className="ml-1 text-sm font-normal text-muted-foreground">· {days.length} days</span></summary>
      <dl className="mt-3 divide-y divide-border">
        {days.map(day => <div key={day.date} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
          <dt className="font-semibold tabular-nums">{day.date}</dt>
          <dd className="min-w-0 space-y-2 tabular-nums text-muted-foreground">
            <p>{day.totals}</p>
            {day.details.map(detail => <div key={detail.label}>
              <p className="font-medium text-foreground">{detail.label}</p>
              <ul className="wrap-anywhere">{detail.lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
            </div>)}
          </dd>
        </div>)}
      </dl>
    </details>
  </article>;
}
