import pdfMake from 'pdfmake/build/pdfmake';
import fonts from 'pdfmake/build/vfs_fonts';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { reportSections, type NutritionReport } from './nutrition-report';

pdfMake.addVirtualFileSystem(fonts);

export function createNutritionPdf(report: NutritionReport): Promise<Blob> {
  const content: Content[] = [
    { text: report.title, style: 'title' },
    { text: report.period, style: 'subtitle' },
    { text: report.coverage, style: 'subtitle' },
  ];
  for (const section of reportSections(report)) {
    content.push({ text: section.title, style: 'section', headlineLevel: 1 });
    for (const { label, lines } of section.rows) {
      content.push({ text: label, style: 'label', headlineLevel: 2 });
      for (const line of lines) content.push({ text: line, margin: [0, 0, 0, 3] });
    }
  }
  const document: TDocumentDefinitions = {
    info: { title: report.title }, pageSize: 'LETTER', pageMargins: [42, 36, 42, 44],
    defaultStyle: { font: 'Roboto', fontSize: 10, color: '#17212d', lineHeight: 1.12 },
    styles: {
      title: { fontSize: 25, bold: true, margin: [0, 0, 0, 8] },
      subtitle: { fontSize: 11, color: '#405464', margin: [0, 0, 0, 4] },
      section: { fontSize: 15, bold: true, color: '#214b53', margin: [0, 12, 0, 4] },
      label: { bold: true, margin: [0, 5, 0, 2] },
    },
    content,
    pageBreakBefore: (node, following) => Boolean(node.headlineLevel && !following.getFollowingNodesOnPage().length),
    footer: (page, total) => ({ text: `${page} / ${total}`, alignment: 'right', margin: [42, 12, 42, 0], color: '#405464', fontSize: 9 }),
  };
  return pdfMake.createPdf(document).getBlob();
}
