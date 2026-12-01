import { reportNumber, type NutritionReport } from './nutrition-report';

export const REPORT_INK = '#18312f';
export const REPORT_TEAL = '#167469';
const paper = '#f5f8f6';
const muted = '#526761';
const grid = '#d7e3dd';
const macroColors = [REPORT_TEAL, '#a25318', '#5955a0'];

export const REPORT_METHODS = [
  'Intake comes from saved food entries and portion estimates. A logged day can still be incomplete; no entry does not mean no intake.',
  'Daily averages divide by days with food entries. Macro energy uses 4 kcal/g protein, 4 kcal/g carbohydrate and 9 kcal/g fat, normalized to those three macros. This can differ from logged calories.',
  'Nutrient averages divide recorded amounts by days with any data for that nutrient. Entry coverage measures data availability, not dietary adequacy. Missing nutrient values are not measured zeros.',
  'Use this report to review logging patterns or discuss your diary with a registered dietitian. It does not diagnose deficiencies or prescribe intake.',
];

export function reportMetrics({ analysis }: NutritionReport) {
  const { average, loggedDays, calendarDays, entries } = analysis;
  const metric = (value: number | undefined, unit: string) => value === undefined ? '—' : `${reportNumber(value)} ${unit}`;
  return [
    { label: 'Daily energy', value: metric(average?.calories, 'kcal'), detail: 'Average per logged day' },
    { label: 'Daily protein', value: metric(average?.protein, 'g'), detail: 'Average per logged day' },
    { label: 'Days logged', value: `${loggedDays} / ${calendarDays}`, detail: `${reportNumber(entries)} food ${entries === 1 ? 'entry' : 'entries'}` },
  ];
}

const svg = (width: number, height: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" rx="10" fill="${paper}"/>${body}</svg>`;
const text = (x: number, y: number, value: string, anchor = 'start', size = 12) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Roboto, Arial, sans-serif" font-size="${size}" fill="${muted}">${value}</text>`;

export function energyChart({ analysis, range }: NutritionReport) {
  if (!analysis.average) return null;
  const width = 520, height = 180, left = 58, right = 498, top = 23, bottom = 144;
  const values = analysis.daily;
  const peak = Math.max(...values.map(value => value ?? 0));
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(peak / 3, 1)));
  const step = [1, 2, 2.5, 5, 10].map(n => n * magnitude).find(n => 3 * n >= peak) ?? magnitude * 10;
  const ceiling = step * 3;
  const x = (i: number) => values.length === 1 ? (left + right) / 2 : left + (right - left) * i / (values.length - 1);
  const y = (n: number) => bottom - (bottom - top) * n / ceiling;
  const ticks = [0, 1, 2, 3].map(i => `<line x1="${left}" x2="${right}" y1="${y(i * step)}" y2="${y(i * step)}" stroke="${grid}"/>${text(left - 8, y(i * step) + 4, reportNumber(step * i), 'end')}`).join('');
  const meanY = y(analysis.average.calories);
  const trend = values.map((n, i) => n === null ? '' : `${i === 0 || values[i - 1] === null ? 'M' : 'L'}${x(i)} ${y(n)}`).join(' ');
  const points = values.map((n, i) => n === null ? '' : `<circle cx="${x(i)}" cy="${y(n)}" r="${values.length > 90 ? 1.4 : values.length > 31 ? 2 : 3}" fill="${REPORT_TEAL}"/>`).join('');
  const dates = range.start === range.end ? text(x(0), 165, range.start, 'middle') : `${text(left, 165, range.start)}${text(right, 165, range.end, 'end')}`;
  return svg(width, height, `${text(14, 15, 'kcal')}${ticks}<line x1="${left}" x2="${right}" y1="${meanY}" y2="${meanY}" stroke="#a25318" stroke-width="1.5" stroke-dasharray="5 4"/><path d="${trend}" fill="none" stroke="${REPORT_TEAL}" stroke-width="1.6"/>${points}${dates}`);
}

export function macroMix({ analysis }: NutritionReport) {
  const total = analysis.macroEnergy.reduce((a, b) => a + b, 0);
  const grams = [analysis.average?.protein, analysis.average?.carbs, analysis.average?.fat];
  return ['Protein', 'Carbohydrate', 'Fat'].map((label, i) => ({ label, color: macroColors[i],
    share: total ? 100 * analysis.macroEnergy[i] / total : null, grams: grams[i] }));
}

export function macroChart(report: NutritionReport) {
  const mix = macroMix(report);
  if (mix[0].share === null) return null;
  const center = 58, radius = 41;
  let angle = -Math.PI / 2;
  const point = (a: number) => `${center + radius * Math.cos(a)} ${center + radius * Math.sin(a)}`;
  const arcs = mix.map(({ share, color }) => {
    if (!share) return '';
    if (share >= 99.999999) return `<circle cx="58" cy="58" r="41" fill="none" stroke="${color}" stroke-width="18"/>`;
    const start = angle;
    angle += share * Math.PI / 50;
    return `<path d="M${point(start)} A41 41 0 ${share > 50 ? 1 : 0} 1 ${point(angle)}" fill="none" stroke="${color}" stroke-width="18"/>`;
  }).join('');
  return svg(116, 116, `${arcs}${text(58, 55, 'Macro', 'middle')}${text(58, 69, 'energy', 'middle')}`);
}

export const ENERGY_KEY = 'Dots show logged daily calories. The dashed line is the logged-day average; gaps are days without entries.';
export const MACRO_KEY = 'Share of estimated energy from protein, carbohydrate and fat. Gram values are averages per logged day.';
export const NUTRIENT_KEY = 'Bars show the share of food entries with a value for each nutrient. Amounts are averages on days with any data for that nutrient.';
