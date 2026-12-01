import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  LineRuleType,
  PageOrientation,
  Packer,
  Paragraph,
  SectionType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlignTable,
  WidthType,
  type ISectionOptions,
} from 'docx';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { saveAndroidExport } from './android-downloads';
import { createReportWorkbookLayout, formatDate, groupActivitiesByDate, outputFilename, type ReportDraft } from './report';
import { reportPhotoUri } from './report-photo';
import { documentationLayout, documentationPhotoPages } from './documentation';

const wordMimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const pageWidth = 11_906;
const pageHeight = 16_838;
const pageMargin = { top: 648, right: 432, bottom: 648, left: 432 };
const contentWidth = pageHeight - pageMargin.left - pageMargin.right;
const fontName = 'Arial';
const textSize = 22;
const lineSpacing = 300;
const activityBorder = { style: BorderStyle.SINGLE, size: 4, color: '333333' } as const;
const activityBorders = {
  top: activityBorder,
  bottom: activityBorder,
  left: activityBorder,
  right: activityBorder,
  insideHorizontal: activityBorder,
  insideVertical: activityBorder,
};

export async function exportDocx(report: ReportDraft) {
  const layout = createReportWorkbookLayout(report);
  const columnWidths = layout.columnWidths.map((width) => Math.round(width / layout.columnWidths.reduce((sum, value) => sum + value, 0) * contentWidth));
  const numberColumnExtra = Math.max(0, 1_200 - columnWidths[0]);
  columnWidths[0] += numberColumnExtra;
  columnWidths[2] -= numberColumnExtra;

  const signatureRows = [
    `${report.place}, ${formatDate(report.reportDate)}`,
    'Yang Melakukan Perjadin,',
    report.employeeName,
    report.nip.trim() === '-' ? '' : `NIP. ${report.nip}`,
  ];
  const longestSignatureLength = signatureRows.reduce((longest, text) => Math.max(longest, text.length), 0);
  const signatureColumnMinimum = Math.ceil(longestSignatureLength * (textSize / 2) * 0.56 * 20 + 250);
  const signatureColumnExtra = Math.max(0, signatureColumnMinimum - columnWidths[4]);
  columnWidths[4] += signatureColumnExtra;
  columnWidths[2] -= signatureColumnExtra;
  columnWidths[4] += contentWidth - columnWidths.reduce((sum, width) => sum + width, 0);

  const children: (Paragraph | Table)[] = [];
  for (let rowIndex = 0; rowIndex < layout.tableHeaderRow; rowIndex += 1) {
    children.push(buildReportParagraph(layout.rows[rowIndex] ?? [], rowIndex, layout, columnWidths));
  }
  children.push(buildActivityTable(report, layout, columnWidths));
  for (let rowIndex = layout.activityEndRow + 1; rowIndex < layout.rows.length; rowIndex += 1) {
    children.push(buildReportParagraph(layout.rows[rowIndex] ?? [], rowIndex, layout, columnWidths));
  }

  const sections: ISectionOptions[] = [{
    properties: { page: { size: { width: pageWidth, height: pageHeight, orientation: PageOrientation.LANDSCAPE }, margin: pageMargin } },
    children,
  }];
  const documentation = buildDocumentationSection(report);
  if (documentation) sections.push(documentation);

  const document = new Document({ sections });
  const base64 = await Packer.toBase64String(document);
  const filename = outputFilename(report, 'docx');

  if (Platform.OS === 'web') {
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    const blob = new Blob([bytes], { type: wordMimeType });
    const uri = window.URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = uri;
    link.download = filename;
    link.click();
    window.setTimeout(() => window.URL.revokeObjectURL(uri), 1000);
    return;
  }

  if (Platform.OS === 'android') {
    await saveAndroidExport(filename, wordMimeType, base64);
    return;
  }

  if (!FileSystem.cacheDirectory) throw new Error('Penyimpanan sementara perangkat tidak tersedia.');
  const uri = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: wordMimeType, dialogTitle: filename });
  }
}

function buildDocumentationSection(report: ReportDraft): ISectionOptions | null {
  const pages = documentationPhotoPages(report);
  if (!pages.length) return null;

  const { margin, photoWidth, singlePhotoHeight, pairedPhotoHeight, photoGap, title, titleFontSize, titleLineHeight, titleGapLines } = documentationLayout;
  const marginInTwips = margin * 20;
  const pixelsPerPoint = 96 / 72;
  const children: Paragraph[] = [];
  let photoNumber = 0;

  pages.forEach((photos, pageIndex) => {
    children.push(new Paragraph({
      children: [new TextRun({ text: title, font: fontName, size: titleFontSize * 2, bold: true })],
      alignment: AlignmentType.CENTER,
      pageBreakBefore: pageIndex > 0,
      keepNext: true,
      spacing: { before: 0, after: titleLineHeight * titleGapLines * 20, line: titleLineHeight * 20, lineRule: LineRuleType.EXACT },
      widowControl: false,
    }));

    const maxHeight = photos.length === 1 ? singlePhotoHeight : pairedPhotoHeight;
    photos.forEach((photo, index) => {
      const scale = Math.min(1, photoWidth * pixelsPerPoint / photo.width, maxHeight * pixelsPerPoint / photo.height);
      photoNumber += 1;
      const description = `Foto dokumentasi pengawasan ${photoNumber}`;
      children.push(new Paragraph({
        children: [new ImageRun({
          type: 'jpg',
          data: reportPhotoUri(photo),
          transformation: {
            width: Math.max(1, Math.floor(photo.width * scale)),
            height: Math.max(1, Math.floor(photo.height * scale)),
          },
          altText: { name: description, description },
        })],
        alignment: AlignmentType.CENTER,
        keepNext: index < photos.length - 1,
        spacing: { before: 0, after: index < photos.length - 1 ? photoGap * 20 : 0 },
        widowControl: false,
      }));
    });
  });

  return {
    properties: {
      type: SectionType.NEXT_PAGE,
      page: {
        size: { width: pageWidth, height: pageHeight, orientation: PageOrientation.PORTRAIT },
        margin: { top: marginInTwips, right: marginInTwips, bottom: marginInTwips, left: marginInTwips },
      },
    },
    children,
  };
}

function buildReportParagraph(
  row: (string | number)[],
  rowIndex: number,
  layout: ReturnType<typeof createReportWorkbookLayout>,
  columnWidths: number[],
) {
  const text = (value: string | number | undefined) => value === undefined ? '' : String(value);
  const titleRow = rowIndex === 0 || rowIndex === 1;
  const sectionTitle = rowIndex === layout.activitySectionTitleRow;
  const signatureRow = layout.signatureRows.has(rowIndex);

  if (titleRow) return createParagraph(text(row[0]), AlignmentType.CENTER, true);
  if (row.length === 0) return blankParagraph();
  if (layout.identityRows.has(rowIndex)) {
    const labelStop = columnWidths[0] + columnWidths[1];
    return new Paragraph({
      children: [new TextRun({ text: `${text(row[0])}\t${text(row[2])}`, font: fontName, size: textSize })],
      tabStops: [{ type: TabStopType.LEFT, position: labelStop }],
      spacing: { before: 0, after: 0, line: lineSpacing },
      widowControl: false,
    });
  }
  if (signatureRow) {
    const signatureCenter = columnWidths.slice(0, 4).reduce((sum, width) => sum + width, 0) + columnWidths[4] / 2;
    return new Paragraph({
      children: [new TextRun({ text: `\t${text(row[4])}`, font: fontName, size: textSize })],
      tabStops: [{ type: TabStopType.CENTER, position: signatureCenter }],
      spacing: { before: 70, after: 70, line: lineSpacing },
      widowControl: false,
      keepLines: true,
    });
  }
  if (sectionTitle) return createParagraph(text(row[0]), AlignmentType.LEFT, true);
  if (text(row[0]) === 'Demikian laporan perjalanan dinas ini dibuat, terima kasih.') {
    return createParagraph(text(row[0]), AlignmentType.LEFT, false);
  }
  if (row[1] === 'Kepada Yth.') {
    return new Paragraph({
      children: [new TextRun({ text: `\t${text(row[1])}\t${text(row[2])}`, font: fontName, size: textSize })],
      tabStops: [
        { type: TabStopType.LEFT, position: columnWidths[0] + 90 },
        { type: TabStopType.LEFT, position: columnWidths[0] + columnWidths[1] + 90 },
      ],
      spacing: { before: 0, after: 0, line: lineSpacing },
      widowControl: false,
    });
  }
  if (typeof row[2] === 'string' && /^[23]\. /.test(row[2])) {
    return new Paragraph({
      children: [new TextRun({ text: `\t\t${text(row[2])}`, font: fontName, size: textSize })],
      tabStops: [
        { type: TabStopType.LEFT, position: columnWidths[0] + 90 },
        { type: TabStopType.LEFT, position: columnWidths[0] + columnWidths[1] + 90 },
      ],
      spacing: { before: 0, after: 0, line: lineSpacing },
      widowControl: false,
    });
  }
  if (typeof row[1] === 'string' && row[1].startsWith('Bersama ini saya laporkan')) {
    return new Paragraph({
      children: [new TextRun({ text: `\t${text(row[1])}`, font: fontName, size: textSize })],
      tabStops: [{ type: TabStopType.LEFT, position: columnWidths[0] + 90 }],
      spacing: { before: 0, after: 0, line: lineSpacing },
      widowControl: false,
    });
  }
  return createParagraph(text(row[0]), AlignmentType.LEFT, false);
}

function buildActivityTable(
  report: ReportDraft,
  layout: ReturnType<typeof createReportWorkbookLayout>,
  columnWidths: number[],
): Table {
  const header = (layout.rows[layout.tableHeaderRow] ?? []).slice(0, 5).map(String);
  const rows = [buildActivityRow(header, columnWidths, true)];
  const groups = groupActivitiesByDate(report.activities);

  groups.forEach((group, groupIndex) => {
    const rowSpan = group.activities.length + 1;
    rows.push(buildActivityRow([String(groupIndex + 1), group.dateLabel, '', '', ''], columnWidths, false, rowSpan));
    group.activities.forEach((activity) => {
      const time = `${activity.startTime || '-'}${activity.startTime || activity.endTime ? ' - ' : ''}${activity.endTime || ''}`;
      rows.push(buildActivityRow([
        '',
        time,
        activity.description || '-',
        activity.problem.trim() || '-',
        activity.solution.trim() || '-',
      ], columnWidths));
    });
  });

  return new Table({
    rows,
    width: { size: contentWidth, type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    borders: activityBorders,
  });
}

function buildActivityRow(cells: string[], columnWidths: number[], header = false, dateRowSpan = 1) {
  const children: TableCell[] = [];
  cells.forEach((value, columnIndex) => {
    if (dateRowSpan > 1 && columnIndex === 0) {
      children.push(createActivityCell(value, columnIndex, columnWidths[columnIndex], header, dateRowSpan));
      return;
    }
    if (dateRowSpan === 1 && columnIndex === 0 && value === '') return;
    children.push(createActivityCell(value, columnIndex, columnWidths[columnIndex], header));
  });
  return new TableRow({ children, cantSplit: true, ...(header ? { tableHeader: true } : {}) });
}

function createActivityCell(text: string, columnIndex: number, width: number, header: boolean, rowSpan = 1) {
  const centered = header || columnIndex !== 2;
  return new TableCell({
    children: [createParagraph(text, centered ? AlignmentType.CENTER : AlignmentType.LEFT, header)],
    width: { size: width, type: WidthType.DXA },
    ...(rowSpan > 1 ? { rowSpan } : {}),
    verticalAlign: VerticalAlignTable.CENTER,
    margins: { top: 55, bottom: 55, left: 70, right: 70 },
  });
}

function blankParagraph() {
  return createParagraph('\u00a0', AlignmentType.LEFT, false);
}

function createParagraph(text: string, alignment: (typeof AlignmentType)[keyof typeof AlignmentType], bold: boolean) {
  const lines = text.split(/\r?\n/);
  const children = lines.map((line, index) => new TextRun({ text: line, font: fontName, size: textSize, bold, ...(index > 0 ? { break: 1 } : {}) }));
  return new Paragraph({ children, alignment, spacing: { before: 0, after: 0, line: lineSpacing }, widowControl: false });
}
