import pdfMake from 'pdfmake/build/pdfmake';
import fonts from 'pdfmake/build/vfs_fonts';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { reportNumber, type NutritionReport } from './nutrition-report';
import { ENERGY_KEY, MACRO_KEY, NUTRIENT_KEY, REPORT_INK, REPORT_METHODS, REPORT_TEAL, energyChart, macroChart, macroMix, reportMetrics } from './nutrition-report-visuals';

pdfMake.addVirtualFileSystem(fonts);

const muted = '#526761';
const light = '#eef4f0';

const section = (text: string): Content => ({ text, style: 'section', headlineLevel: 1 });
const note = (text: string): Content => ({ text, style: 'note' });
const band = (label: string, title: string, subtitle: string): Content => ({
  table: { widths: ['*'], body: [[{ fillColor: REPORT_INK, color: '#ffffff', margin: [17, 12, 17, 12], stack: [
    { text: label, color: '#a8d9c9', fontSize: 9, characterSpacing: 1.35, bold: true },
    { text: title, fontSize: 29, bold: true, margin: [0, 3, 0, 4] },
    { text: subtitle, color: '#d1e4dc' },
  ] }]] }, layout: 'noBorders',
});

function overview(report: NutritionReport): Content[] {
  const energy = energyChart(report), macro = macroChart(report);
  return [
    band('OPENCALORY  /  DIARY ANALYSIS', report.title, `${report.period}  |  ${report.coverage}`),
    { margin: [0, 14, 0, 1], columns: reportMetrics(report).map(({ label, value, detail }) => ({
      width: '*', table: { widths: ['*'], body: [[{ fillColor: light, margin: [9, 6, 9, 7], stack: [
        { text: label, color: muted, fontSize: 10 }, { text: value, fontSize: 21, bold: true }, { text: detail, color: muted, fontSize: 8 },
      ] }]] }, layout: 'noBorders',
    })), columnGap: 9 },
    section('Energy over time'),
    ...(energy ? [{ svg: energy, width: 528, height: 158 }, note(ENERGY_KEY)] : [note('No food entries in this period. Add diary entries or choose another date range to see intake patterns.')]),
    section('Macro energy split'),
    ...(macro ? [{ columns: [{ svg: macro, width: 94, height: 94 }, { width: '*', margin: [0, 10, 0, 0], stack: macroMix(report).map(({ label, color, share, grams }) => ({
      columns: [{ text: label, color, bold: true }, { text: `${reportNumber(share ?? 0)}%  ·  ${reportNumber(grams ?? 0)} g/day`, alignment: 'right' as const, bold: true }], margin: [0, 0, 0, 9] as [number, number, number, number],
    })) }], columnGap: 14 }, note(MACRO_KEY)] as Content[] : [note('No nonzero macro energy recorded.')]),
    section('How to read this report'),
    { ul: REPORT_METHODS, color: muted, fontSize: 9, lineHeight: 1.16 },
  ];
}

function nutrientPage(report: NutritionReport): Content[] {
  const { entries } = report.analysis;
  return [
    { stack: [band('OPENCALORY  /  NUTRIENT ANALYSIS', 'Nutrients & coverage', report.period), note(NUTRIENT_KEY)], pageBreak: 'before' },
    { margin: [0, 8, 0, 0], table: { widths: ['*', 155, 137], headerRows: 1, dontBreakRows: true, body: [
      ['Nutrient', 'Recorded average', 'Entry coverage'].map(text => ({ text, fillColor: REPORT_TEAL, color: '#ffffff', bold: true, margin: [6, 6, 6, 6] })),
      ...report.nutrients.map((n, i) => {
        const fillColor = i % 2 === 0 ? light : '#ffffff';
        const margin: [number, number, number, number] = [6, 7, 6, 7];
        return [{ text: n.label, bold: true, fillColor, margin }, {
          text: n.average === null ? 'No nutrient data' : `${reportNumber(n.average)} ${n.unit}/day\n${n.days} ${n.days === 1 ? 'day' : 'days'} with data`, fillColor, margin,
        }, { stack: [
          { canvas: [{ type: 'rect' as const, x: 0, y: 0, w: 100, h: 5, color: '#d5e3dc' }, ...(n.entries && entries ? [{ type: 'rect' as const, x: 0, y: 0, w: 100 * n.entries / entries, h: 5, color: REPORT_TEAL }] : [])] },
          { text: `${n.entries} of ${entries} entries have data`, margin: [0, 4, 0, 0] as [number, number, number, number] },
        ], fillColor, margin }];
      }),
    ] }, layout: 'noBorders' },
    note('A low coverage bar calls for reviewing the source entries, not concluding that intake was low.'),
  ];
}

function dailyPage(report: NutritionReport): Content[] {
  return [
    { stack: [band('OPENCALORY  /  RECORDS APPENDIX', 'Daily records', report.period), note('An unlogged date has no food entries; it does not count as zero intake.')], pageBreak: 'before' },
    { margin: [0, 7, 0, 0], table: { widths: [90, '*'], headerRows: 1, keepWithHeaderRows: 1, body: [
      ['Date', 'Recorded intake & optional details'].map(text => ({ text, fillColor: REPORT_TEAL, color: '#ffffff', margin: [5, 5, 5, 5], bold: true })),
      ...report.days.flatMap(({ date, totals, details }, i) => {
        const fillColor = i % 2 === 0 ? light : '#ffffff';
        const margin: [number, number, number, number] = [5, 4, 5, 4];
        return [ [{ text: date, bold: true, fillColor, margin }, { text: totals, fillColor, margin }],
          ...details.flatMap(({ label, lines }) => lines.map(line => [{ text: date, color: muted, fillColor, margin }, {
            text: [{ text: `${label}: `, bold: true }, line], fillColor, margin,
          }])),
        ];
      }),
    ] }, layout: 'noBorders' },
  ];
}

export function createNutritionPdf(report: NutritionReport): Promise<Blob> {
  const document: TDocumentDefinitions = {
    info: { title: report.title, subject: 'Food diary analysis' }, pageSize: 'LETTER', pageMargins: [42, 36, 42, 44],
    defaultStyle: { font: 'Roboto', fontSize: 10, color: REPORT_INK, lineHeight: 1.1 },
    styles: {
      section: { fontSize: 15, bold: true, color: REPORT_INK, margin: [0, 10, 0, 4] },
      note: { fontSize: 9, color: muted, margin: [0, 6, 0, 4] },
    },
    content: [...overview(report), ...(report.nutrients.length ? nutrientPage(report) : []), ...dailyPage(report)],
    pageBreakBefore: (node, following) => Boolean(node.headlineLevel && !following.getFollowingNodesOnPage().length),
    footer: (page, total) => ({ columns: [{ text: 'openCalory  /  Private food diary' }, { text: `${page} / ${total}`, alignment: 'right' }], margin: [42, 12, 42, 0], color: muted, fontSize: 9 }),
  };
  return pdfMake.createPdf(document).getBlob();
}
