import {
  AlignmentType,
  BorderStyle,
  Document,
  PageOrientation,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlignTable,
  WidthType,
} from 'docx';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { createReportWorkbookLayout, formatDate, outputFilename, type ReportDraft } from './report';

const wordMimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const pageWidth = 11_906;
const pageHeight = 16_838;
const pageMargin = { top: 648, right: 432, bottom: 648, left: 432 };
const contentWidth = pageHeight - pageMargin.left - pageMargin.right;
const fontName = 'Arial';
const textSize = 22;
const lineSpacing = 300;
const noBorder = { style: BorderStyle.NIL, size: 0, color: 'FFFFFF' } as const;
const plainBorders = {
  top: noBorder,
  bottom: noBorder,
  left: noBorder,
  right: noBorder,
  insideHorizontal: noBorder,
  insideVertical: noBorder,
};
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
  const totalColumnWidth = layout.columnWidths.reduce((sum, width) => sum + width, 0);
  const columnWidths = layout.columnWidths.map((width) => Math.round(width / totalColumnWidth * contentWidth));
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
  const rowSpans = new Map<number, Map<number, number>>();

  const getSpans = (rowIndex: number) => {
    const spans = new Map<number, number>();
    layout.merges.forEach((range) => {
      if (range.s.r === rowIndex && range.e.r === rowIndex && range.e.c > range.s.c) {
        spans.set(range.s.c, range.e.c - range.s.c + 1);
      }
    });

    const row = layout.rows[rowIndex] ?? [];
    if (layout.identityRows.has(rowIndex)) {
      spans.set(0, 2);
      spans.set(2, 3);
    } else if (row[1] === 'Kepada Yth.' || (typeof row[2] === 'string' && /^[23]\. /.test(row[2]))) {
      spans.set(2, 3);
    } else if (typeof row[1] === 'string' && row[1].startsWith('Bersama ini saya laporkan')) {
      spans.set(1, 4);
    } else if (row[0] === 'Demikian laporan perjalanan dinas ini dibuat, terima kasih.' || rowIndex === layout.activitySectionTitleRow || row.length === 0) {
      spans.set(0, 5);
    }
    return spans;
  };

  layout.rows.forEach((_, rowIndex) => rowSpans.set(rowIndex, getSpans(rowIndex)));

  const buildRow = (rowIndex: number, activityTable = false) => {
    const row = layout.rows[rowIndex] ?? [];
    const spans = rowSpans.get(rowIndex) ?? new Map<number, number>();
    const children: TableCell[] = [];
    const detailRow = activityTable && layout.activityDetailRows.has(rowIndex);
    const titleRow = rowIndex === 0 || rowIndex === 1;
    const sectionTitle = rowIndex === layout.activitySectionTitleRow;
    const headerRow = rowIndex === layout.tableHeaderRow;
    const signatureRow = layout.signatureRows.has(rowIndex);

    for (let columnIndex = 0; columnIndex < 5; columnIndex += 1) {
      if (detailRow && columnIndex === 0) continue;
      const mergedIntoPrevious = Array.from(spans.entries()).some(([start, span]) => columnIndex > start && columnIndex < start + span);
      if (mergedIntoPrevious) continue;

      const span = spans.get(columnIndex) ?? 1;
      const text = row[columnIndex] === undefined ? '' : String(row[columnIndex]);
      const centered = (activityTable && columnIndex !== 2) || titleRow || headerRow || (signatureRow && columnIndex === 4);
      const bold = titleRow || sectionTitle || headerRow;
      const paragraph = createParagraph(text, centered ? AlignmentType.CENTER : AlignmentType.LEFT, bold);
      const dateRowSpan = activityTable && columnIndex === 0 ? layout.activityDateRows.get(rowIndex) : undefined;
      const width = columnWidths.slice(columnIndex, columnIndex + span).reduce((sum, value) => sum + value, 0);

      children.push(new TableCell({
        children: [paragraph],
        width: { size: width, type: WidthType.DXA },
        ...(span > 1 ? { columnSpan: span } : {}),
        ...(dateRowSpan && dateRowSpan > 1 ? { rowSpan: dateRowSpan } : {}),
        verticalAlign: layout.identityRows.has(rowIndex) ? VerticalAlignTable.TOP : VerticalAlignTable.CENTER,
        margins: signatureRow
          ? { top: 70, bottom: 70, left: 35, right: 35 }
          : { top: activityTable ? 55 : 0, bottom: activityTable ? 55 : 0, left: activityTable ? 70 : 35, right: activityTable ? 70 : 35 },
      }));
    }

    return new TableRow({ children, cantSplit: true, ...(activityTable && headerRow ? { tableHeader: true } : {}) });
  };

  const createTable = (start: number, end: number, activityTable = false) => new Table({
    rows: Array.from({ length: end - start + 1 }, (_, offset) => buildRow(start + offset, activityTable)),
    width: { size: contentWidth, type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    borders: activityTable ? activityBorders : plainBorders,
  });

  const children = [
    createTable(0, layout.tableHeaderRow - 1),
    createTable(layout.tableHeaderRow, layout.activityEndRow, true),
    createTable(layout.activityEndRow + 1, layout.rows.length - 1),
  ];
  const document = new Document({
    sections: [{
      properties: { page: { size: { width: pageWidth, height: pageHeight, orientation: PageOrientation.LANDSCAPE }, margin: pageMargin } },
      children,
    }],
  });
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

  if (!FileSystem.cacheDirectory) throw new Error('Penyimpanan sementara perangkat tidak tersedia.');
  const uri = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: wordMimeType, dialogTitle: filename });
  }
}

function createParagraph(text: string, alignment: (typeof AlignmentType)[keyof typeof AlignmentType], bold: boolean) {
  const lines = text.split(/\r?\n/);
  const children = lines.map((line, index) => new TextRun({ text: line, font: fontName, size: textSize, bold, ...(index > 0 ? { break: 1 } : {}) }));
  return new Paragraph({ children, alignment, spacing: { before: 0, after: 0, line: lineSpacing }, widowControl: false });
}
