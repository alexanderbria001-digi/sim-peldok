import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import * as XLSX from 'xlsx-js-style';
import { saveAndroidExport } from './android-downloads';
import { documentationPhotoPages } from './documentation';
import { appendDocumentationPages, getPdfPageCount } from './export-pdf-documentation';
import { createReportWorkbookLayout, getPdfOrientation, groupActivitiesByDate, outputFilename, reportHtml, type ReportDraft, type ReportWorkbookLayout } from './report';

export async function exportPdf(report: ReportDraft): Promise<'downloaded' | 'shared' | 'saved'> {
  if (Platform.OS === 'web') {
    const { downloadPdfInBrowser } = await import('./export-pdf');
    await downloadPdfInBrowser(report);
    return 'downloaded';
  }
  const photoPages = documentationPhotoPages(report);
  const filename = outputFilename(report, 'pdf');
  const needsBase64 = Platform.OS === 'android' || photoPages.length > 0;
  const layout = createReportWorkbookLayout(report);
  const file = await renderNativeReportPdf(report, layout, needsBase64);
  let sharedUri = file.uri;

  if (needsBase64) {
    try {
      if (!file.base64) throw new Error('PDF sudah dibuat tetapi isinya tidak tersedia untuk disimpan.');
      let base64 = file.base64;
      if (photoPages.length > 0) {
        base64 = await appendDocumentationPages(base64, photoPages);
      }
      if (Platform.OS === 'android') {
        await saveAndroidExport(filename, 'application/pdf', base64);
        return 'downloaded';
      }
      if (!FileSystem.cacheDirectory) throw new Error('Penyimpanan sementara perangkat tidak tersedia.');
      sharedUri = `${FileSystem.cacheDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(sharedUri, base64, { encoding: FileSystem.EncodingType.Base64 });
    } finally {
      await discardTemporaryPdf(file.uri);
    }
  }
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(sharedUri, { mimeType: 'application/pdf', dialogTitle: filename });
    return 'shared';
  }
  return 'saved';
}

async function renderNativeReportPdf(report: ReportDraft, layout: ReportWorkbookLayout, base64: boolean): Promise<Print.FilePrintResult> {
  const orientation = getPdfOrientation(report);
  const pageSize = orientation === 'landscape' ? { width: 842, height: 595 } : { width: 595, height: 842 };
  const printReport = (options: Parameters<typeof reportHtml>[1], includeBase64: boolean) => Print.printToFileAsync({
    html: reportHtml(report, options, layout),
    ...pageSize,
    base64: includeBase64,
  });
  const countPages = async (options: Parameters<typeof reportHtml>[1]) => {
    const probe = await printReport(options, Platform.OS === 'android');
    try {
      if (Platform.OS === 'android' && probe.base64) return await getPdfPageCount(probe.base64);
      return probe.numberOfPages;
    } finally {
      await discardTemporaryPdf(probe.uri);
    }
  };
  let forceSignaturePageBreak = false;
  let scale = 1;
  try {
    forceSignaturePageBreak = await countPages({ activityOnly: true }) > 1;
    if (!forceSignaturePageBreak) {
      const throughActivityPages = await countPages({ throughActivityOnly: true });
      const throughSignaturePages = await countPages({ throughSignatureOnly: true });
      if (orientation === 'landscape' && throughSignaturePages > throughActivityPages) {
        const candidates = [0.95, 0.9, 0.85, 0.8, 0.75, 0.7];
        let low = 0;
        let high = candidates.length - 1;
        let foundScale = false;
        while (low <= high) {
          const middle = Math.floor((low + high) / 2);
          const candidateScale = candidates[middle];
          const candidateSignaturePages = await countPages({ throughSignatureOnly: true, scale: candidateScale });
          let signatureFitsActivityPage = candidateSignaturePages <= throughActivityPages;
          if (signatureFitsActivityPage && throughActivityPages > 1) {
            const candidateActivityPages = await countPages({ throughActivityOnly: true, scale: candidateScale });
            signatureFitsActivityPage = candidateSignaturePages <= candidateActivityPages;
          }
          if (signatureFitsActivityPage) {
            scale = candidateScale;
            foundScale = true;
            high = middle - 1;
          } else {
            low = middle + 1;
          }
        }
        if (!foundScale) forceSignaturePageBreak = true;
      }
    }
  } catch {
    forceSignaturePageBreak = true;
    scale = 1;
  }
  return printReport({ forceSignaturePageBreak, scale }, base64);
}

async function discardTemporaryPdf(uri: string) {
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // Temporary export files may already have been removed by the operating system.
  }
}

export async function exportXlsx(report: ReportDraft) {
  const workbook = XLSX.utils.book_new();
  const layout = createReportWorkbookLayout(report);
  const rows = layout.rows;
  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  layout.identityRows.forEach((rowIndex) => {
    [0, 2].forEach((columnIndex) => {
      const address = XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex });
      const cell = worksheet[address] ?? { t: 's', v: '' };
      cell.s = {
        ...cell.s,
        alignment: { ...cell.s?.alignment, vertical: 'top', wrapText: true },
      };
      worksheet[address] = cell;
    });
  });
  layout.signatureRows.forEach((rowIndex) => {
    const address = XLSX.utils.encode_cell({ r: rowIndex, c: 4 });
    const cell = worksheet[address] ?? { t: 's', v: '' };
    cell.s = {
      ...cell.s,
      alignment: { ...cell.s?.alignment, horizontal: 'center', vertical: 'center', wrapText: true },
    };
    worksheet[address] = cell;
  });
  const activitySectionTitleRow = layout.activitySectionTitleRow;
  if (activitySectionTitleRow >= 0) {
    const address = XLSX.utils.encode_cell({ r: activitySectionTitleRow, c: 0 });
    const cell = worksheet[address] ?? { t: 's', v: '' };
    cell.s = { ...cell.s, font: { ...cell.s?.font, bold: true } };
    worksheet[address] = cell;
  }
  [0, 1].forEach((rowIndex) => {
    const address = XLSX.utils.encode_cell({ r: rowIndex, c: 0 });
    const cell = worksheet[address] ?? { t: 's', v: '' };
    cell.s = {
      ...cell.s,
      font: { ...cell.s?.font, bold: true },
      alignment: { ...cell.s?.alignment, horizontal: 'center', vertical: 'center' },
    };
    worksheet[address] = cell;
  });
  const tableHeaderRow = layout.tableHeaderRow;
  if (tableHeaderRow >= 0) {
    const activityRowCount = groupActivitiesByDate(report.activities)
      .reduce((total, group) => total + group.activities.length + 1, 0);
    const lastActivityRow = tableHeaderRow + activityRowCount;

    const borderColor = { rgb: '333333' };
    const activityTableStyle: XLSX.CellStyle = {
      border: {
        top: { style: 'thin', color: borderColor },
        bottom: { style: 'thin', color: borderColor },
        left: { style: 'thin', color: borderColor },
        right: { style: 'thin', color: borderColor },
      },
      alignment: { vertical: 'center', wrapText: true },
    };
    for (let rowIndex = tableHeaderRow; rowIndex <= lastActivityRow; rowIndex += 1) {
      for (let columnIndex = 0; columnIndex < 5; columnIndex += 1) {
        const address = XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex });
        const cell = worksheet[address] ?? { t: 's', v: '' };
        cell.s = {
          ...activityTableStyle,
          ...(rowIndex === tableHeaderRow ? { font: { bold: true } } : {}),
          alignment: {
            horizontal: rowIndex === tableHeaderRow || columnIndex < 2 || columnIndex >= 3 ? 'center' : 'left',
            vertical: 'center',
            wrapText: true,
          },
        };
        worksheet[address] = cell;
      }
    }
  }
  worksheet['!merges'] = layout.merges;
  worksheet['!cols'] = layout.columnWidths.map((width) => ({ wch: width }));
  worksheet['!pageSetup'] = { orientation: 'landscape', paperSize: 9, fitToWidth: 1, fitToHeight: 0 };
  worksheet['!margins'] = { left: 0.3, right: 0.3, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 };
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Laporan');
  const filename = outputFilename(report, 'xlsx');
  if (Platform.OS === 'web') {
    XLSX.writeFile(workbook, filename, { bookType: 'xlsx' });
    return;
  }
  const base64 = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
  if (Platform.OS === 'android') {
    await saveAndroidExport(filename, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64);
    return;
  }
  const uri = `${FileSystem.cacheDirectory}${filename}`;
  await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      dialogTitle: filename,
    });
  }
}
