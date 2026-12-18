import * as pdfMake from 'pdfmake/build/pdfmake';
import * as pdfFonts from 'pdfmake/build/vfs_fonts';
import type { Content, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces';
import { documentationLayout, documentationPhotoBounds, documentationPhotoPages } from './documentation';
import { createReportWorkbookLayout, getPdfOrientation, getSignatureBlockWidthPoints, outputFilename, type ReportDraft, type ReportWorkbookLayout } from './report';

type PdfCell = TableCell;
type PlainCellProperties = {
  alignment?: 'left' | 'center' | 'right' | 'justify';
  colSpan?: number;
  style?: string;
  verticalAlignment?: 'top' | 'middle' | 'bottom';
};

const PAGE_MARGINS = [21.6, 32.4, 21.6, 32.4] as const;
const ACTIVITY_PADDING = 3.75;
const ACTIVITY_BORDER_WIDTH = 0.75;

function getPdfMakeApi() {
  return (pdfMake as unknown as { default?: typeof pdfMake }).default ?? pdfMake;
}

function withTrackingId(id: string, content: Record<string, unknown>): Content {
  return { id, ...content } as unknown as Content;
}

function plainCell(text: string, properties: PlainCellProperties = {}): PdfCell {
  return { text, verticalAlignment: 'bottom', ...properties };
}

function getColumnWidths(columnWidths: number[], scale: number): `${number}%`[] {
  const totalColumnWidth = columnWidths.reduce((sum, width) => sum + width, 0);
  return columnWidths.map((width) => `${width / totalColumnWidth * 100 * scale}%` as `${number}%`);
}

function createPlainTableLayout(scale: number) {
  return {
    hLineWidth: () => 0,
    vLineWidth: () => 0,
    paddingLeft: () => 1.5 * scale,
    paddingRight: () => 1.5 * scale,
    paddingTop: () => 0,
    paddingBottom: () => 0,
    defaultBorder: false,
  };
}

function makeSpanRow(text: string, columnSpan: number, style?: string): PdfCell[] {
  return [
    plainCell(text, { colSpan: columnSpan, ...(style ? { style } : {}) }),
    ...Array.from({ length: columnSpan - 1 }, () => plainCell('')),
  ];
}

function makePlainRows(layout: ReportWorkbookLayout, start: number, end: number): PdfCell[][] {
  return layout.rows.slice(start, end).map((row, offset) => {
    const rowIndex = start + offset;
    const values = Array.from({ length: 5 }, (_, column) => String(row[column] ?? ''));

    if (rowIndex === 0 || rowIndex === 1) return makeSpanRow(values[0], 5, 'title');
    if (layout.identityRows.has(rowIndex)) {
      return [
        plainCell(values[0], { colSpan: 2, verticalAlignment: 'top' }), plainCell(''),
        plainCell(values[2], { colSpan: 3, verticalAlignment: 'top' }), plainCell(''), plainCell(''),
      ];
    }
    if (layout.signatureRows.has(rowIndex)) {
      return [plainCell(''), plainCell(''), plainCell(''), plainCell(''), plainCell(values[4], { alignment: 'center' })];
    }
    if (rowIndex === layout.activitySectionTitleRow) return makeSpanRow(values[0], 5, 'sectionTitle');
    if (row.length === 0) return [plainCell(' ', { colSpan: 5 }), plainCell(''), plainCell(''), plainCell(''), plainCell('')];
    if (row[1] === 'Kepada Yth.') {
      return [plainCell(''), plainCell(values[1]), plainCell(values[2], { colSpan: 3 }), plainCell(''), plainCell('')];
    }
    if (typeof row[2] === 'string' && /^[23]\. /.test(row[2])) {
      return [plainCell(''), plainCell(''), plainCell(values[2], { colSpan: 3 }), plainCell(''), plainCell('')];
    }
    if (typeof row[1] === 'string' && row[1].startsWith('Bersama ini saya laporkan')) {
      return [plainCell(''), plainCell(values[1], { colSpan: 4 }), plainCell(''), plainCell(''), plainCell('')];
    }
    if (row[0] === 'Demikian laporan perjalanan dinas ini dibuat, terima kasih.') {
      return makeSpanRow(values[0], 5);
    }
    return values.map((value) => plainCell(value));
  });
}

function makePortraitSignatureRows(layout: ReportWorkbookLayout): PdfCell[][] {
  return layout.rows.slice(layout.signatureBlockStartRow, layout.signatureBlockEndRow + 1).map((row) => [
    plainCell(row.length === 0 ? ' ' : String(row[4] ?? ''), { alignment: 'center', verticalAlignment: 'middle' }),
  ]);
}

function makeActivityRows(layout: ReportWorkbookLayout): PdfCell[][] {
  if (layout.tableHeaderRow < 0) return [];

  const header = layout.rows[layout.tableHeaderRow].slice(0, 5).map((value) => ({
    text: String(value ?? ''),
    style: 'tableHeader',
  }));
  const rows: PdfCell[][] = [header];

  for (let rowIndex = layout.tableHeaderRow + 1; rowIndex <= layout.activityEndRow; rowIndex += 1) {
    const row = layout.rows[rowIndex];
    const values = Array.from({ length: 5 }, (_, column) => String(row[column] ?? ''));
    const dateRowSpan = layout.activityDateRows.get(rowIndex);

    if (dateRowSpan) {
      rows.push([
        { text: values[0], rowSpan: dateRowSpan, alignment: 'center', verticalAlignment: 'middle' },
        { text: values[1], alignment: 'center', verticalAlignment: 'middle' },
        ...values.slice(2).map((text) => ({ text, alignment: 'center' as const, verticalAlignment: 'middle' as const })),
      ]);
      continue;
    }

    const detailRow = layout.activityDetailRows.has(rowIndex);
    rows.push([
      { text: '', alignment: 'center', verticalAlignment: 'middle' },
      { text: values[1], alignment: 'center', verticalAlignment: 'middle' },
      { text: values[2], alignment: detailRow ? 'left' : 'center', verticalAlignment: 'middle' },
      { text: values[3], alignment: 'center', verticalAlignment: 'middle' },
      { text: values[4], alignment: 'center', verticalAlignment: 'middle' },
    ]);
  }

  return rows;
}

type PdfPageCapture = { totalPages: number; pagesById: Map<string, number[]> };

function createDocumentationSections(photoPages: ReturnType<typeof documentationPhotoPages>): Content[] {
  const { margin, photoGap, title, titleFontSize, titleLineHeight, titleGapLines } = documentationLayout;
  return photoPages.map((photos) => ({
    pageSize: 'A4',
    pageOrientation: 'portrait',
    pageMargins: margin,
    section: [
      {
        text: title,
        alignment: 'center',
        bold: true,
        fontSize: titleFontSize,
        margin: [0, 0, 0, titleLineHeight * titleGapLines],
      },
      ...photos.map((photo, index): Content => {
        const bounds = documentationPhotoBounds(photo, photos.length);
        return {
          image: `data:image/jpeg;base64,${photo.base64}`,
          alignment: 'center',
          fit: [bounds.width, bounds.height],
          margin: [0, index === 0 ? 0 : photoGap, 0, 0],
        };
      }),
    ],
  }));
}

function createReportPdfDefinition(report: ReportDraft, layout: ReportWorkbookLayout, photoPages: ReturnType<typeof documentationPhotoPages>, scale: number, pageCapture: PdfPageCapture, forceSignaturePageBreak: boolean): TDocumentDefinitions {
  const plainColumnWidths = getColumnWidths(layout.columnWidths, scale);
  const activityColumnWidths = getColumnWidths(layout.columnWidths, scale);
  const plainTableLayout = createPlainTableLayout(scale);
  const signatureTableLayout = {
    ...plainTableLayout,
    paddingTop: () => 1.5 * scale,
    paddingBottom: () => 1.5 * scale,
  };
  const tableRows = makeActivityRows(layout);
  const topRows = layout.tableHeaderRow >= 0
    ? makePlainRows(layout, 0, layout.tableHeaderRow)
    : makePlainRows(layout, 0, layout.rows.length);
  const bottomStartRow = layout.activityEndRow + 1;
  const hasSignatureBlock = layout.signatureBlockStartRow >= bottomStartRow;
  const bottomRows = makePlainRows(
    layout,
    bottomStartRow,
    hasSignatureBlock ? layout.signatureBlockStartRow : layout.rows.length,
  );
  const portrait = getPdfOrientation(report) === 'portrait';
  const signatureRows = hasSignatureBlock
    ? portrait
      ? makePortraitSignatureRows(layout)
      : makePlainRows(layout, layout.signatureBlockStartRow, layout.signatureBlockEndRow + 1)
    : [];
  const afterSignatureRows = hasSignatureBlock
    ? makePlainRows(layout, layout.signatureBlockEndRow + 1, layout.rows.length)
    : [];
  const content: TDocumentDefinitions['content'] = [
    withTrackingId('report-top', {
      table: { widths: plainColumnWidths, body: topRows },
      tableAlignment: 'center',
      layout: plainTableLayout,
    }),
    ...(tableRows.length ? [withTrackingId('activity-table', {
      table: { widths: activityColumnWidths, headerRows: 1, keepWithHeaderRows: 1, dontBreakRows: true, body: tableRows },
      tableAlignment: 'center',
      layout: {
        hLineWidth: () => ACTIVITY_BORDER_WIDTH * scale,
        vLineWidth: () => ACTIVITY_BORDER_WIDTH * scale,
        hLineColor: () => '#333333',
        vLineColor: () => '#333333',
        paddingLeft: () => ACTIVITY_PADDING * scale,
        paddingRight: () => ACTIVITY_PADDING * scale,
        paddingTop: () => 2.25 * scale,
        paddingBottom: () => 2.25 * scale,
      },
    })] : []),
    ...(bottomRows.length ? [withTrackingId('report-before-signature', {
      table: { widths: plainColumnWidths, body: bottomRows },
      tableAlignment: 'center',
      layout: plainTableLayout,
    })] : []),
    ...(signatureRows.length ? [withTrackingId('signature-block', {
      ...(forceSignaturePageBreak ? { pageBreak: 'before' } : {}),
      unbreakable: true,
      table: { widths: portrait ? [getSignatureBlockWidthPoints(report, scale)] : plainColumnWidths, body: signatureRows },
      tableAlignment: portrait ? 'right' : 'center',
      layout: signatureTableLayout,
    })] : []),
    ...(afterSignatureRows.length ? [withTrackingId('report-after-signature', {
      table: { widths: plainColumnWidths, body: afterSignatureRows },
      tableAlignment: 'center',
      layout: plainTableLayout,
    })] : []),
    ...createDocumentationSections(photoPages),
  ];

  return {
    pageSize: 'A4',
    pageOrientation: getPdfOrientation(report),
    pageMargins: [...PAGE_MARGINS],
    content,
    defaultStyle: { font: 'Roboto', fontSize: 11 * scale, lineHeight: 1.15 },
    styles: {
      title: { bold: true, alignment: 'center' },
      sectionTitle: { bold: true },
      tableHeader: { bold: true, alignment: 'center' },
    },
    pageBreakBefore: (currentNode) => {
      if (currentNode.id) pageCapture.pagesById.set(currentNode.id, currentNode.pageNumbers);
      pageCapture.totalPages = Math.max(pageCapture.totalPages, currentNode.pages);
      return false;
    },
  };
}

async function renderReportPdf(report: ReportDraft, layout: ReportWorkbookLayout, photoPages: ReturnType<typeof documentationPhotoPages>, scale: number, forceSignaturePageBreak = false) {
  const pageCapture: PdfPageCapture = { totalPages: 0, pagesById: new Map() };
  const document = createReportPdfDefinition(report, layout, photoPages, scale, pageCapture, forceSignaturePageBreak);
  const blob = await getPdfMakeApi().createPdf(document).getBlob();
  return { blob, pageCapture };
}

function signatureSharesActivityPage(pageCapture: PdfPageCapture): boolean {
  const activityPages = pageCapture.pagesById.get('activity-table') ?? [];
  const signaturePages = pageCapture.pagesById.get('signature-block') ?? [];
  if (signaturePages.length === 0) return true;
  const activityPage = new Set(activityPages);
  return activityPage.size === 1 && signaturePages.every((page) => activityPage.has(page));
}

function activityTableSpansPages(pageCapture: PdfPageCapture): boolean {
  const pages = pageCapture.pagesById.get('activity-table') ?? [];
  return new Set(pages).size > 1;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const link = window.document.createElement('a');
  link.href = url;
  link.download = filename;
  window.document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

export async function downloadPdfInBrowser(report: ReportDraft): Promise<void> {
  const pdfMakeApi = getPdfMakeApi();
  const virtualFileSystem = (pdfFonts as unknown as { default?: typeof pdfFonts }).default ?? pdfFonts;
  pdfMakeApi.addVirtualFileSystem(virtualFileSystem);

  const layout = createReportWorkbookLayout(report);
  const photoPages = documentationPhotoPages(report);
  let scale = 1;
  let renderedPdf = await renderReportPdf(report, layout, photoPages, scale);
  const forceSignaturePageBreak = activityTableSpansPages(renderedPdf.pageCapture);
  if (forceSignaturePageBreak) {
    renderedPdf = await renderReportPdf(report, layout, photoPages, scale, true);
  } else if (getPdfOrientation(report) === 'landscape' && !signatureSharesActivityPage(renderedPdf.pageCapture)) {
    const candidates = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7];
    let low = 0;
    let high = candidates.length - 1;
    let best: Awaited<ReturnType<typeof renderReportPdf>> | null = null;
    let bestScale = scale;

    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      const candidateScale = candidates[middle];
      const candidate = await renderReportPdf(report, layout, photoPages, candidateScale);
      if (!activityTableSpansPages(candidate.pageCapture) && signatureSharesActivityPage(candidate.pageCapture)) {
        best = candidate;
        bestScale = candidateScale;
        high = middle - 1;
      } else {
        low = middle + 1;
      }
    }

    if (best) {
      renderedPdf = best;
      scale = bestScale;
    }
  }

  downloadBlob(renderedPdf.blob, outputFilename(report, 'pdf'));
}
