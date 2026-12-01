export type Activity = {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  description: string;
  problem: string;
  solution: string;
};

export type ActivityDateGroup = {
  dateKey: string;
  dateLabel: string;
  activities: Activity[];
};

export type DestinationType = 'desa' | 'kelurahan';

export type DocumentationPhoto = {
  base64: string;
  width: number;
  height: number;
};

export type ReportDraft = {
  id: string;
  createdAt: string;
  updatedAt: string;
  identityMode: 'self' | 'other';
  employeeName: string;
  nip: string;
  position: string;
  taskNumber: string;
  purpose: string;
  village: string;
  villageType?: DestinationType | '';
  district: string;
  tripStart: string;
  tripEnd: string;
  titleYear: string;
  titleYearEdited: boolean;
  reportDate: string;
  place: string;
  activities: Activity[];
  documentationPhoto?: DocumentationPhoto | null;
  documentationPhotos?: DocumentationPhoto[];
};

export type EmployeeProfile = {
  name: string;
  nip: string;
  position: string;
};

export type WorkbookMergeRange = {
  s: { r: number; c: number };
  e: { r: number; c: number };
};

export type ReportWorkbookLayout = {
  rows: (string | number)[][];
  merges: WorkbookMergeRange[];
  columnWidths: number[];
  tableHeaderRow: number;
  activityEndRow: number;
  activityDateRows: Map<number, number>;
  activityDetailRows: Set<number>;
  identityRows: Set<number>;
  signatureRows: Set<number>;
  signatureBlockStartRow: number;
  signatureBlockEndRow: number;
  activitySectionTitleRow: number;
};

export const blankProfile: EmployeeProfile = { name: '', nip: '', position: '' };

export function newActivity(date = ''): Activity {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    date,
    startTime: '',
    endTime: '',
    description: '',
    problem: '',
    solution: '',
  };
}

export function newReport(profile: EmployeeProfile = blankProfile): ReportDraft {
  const today = new Date();
  const date = toIndonesianDate(today);
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: today.toISOString(),
    updatedAt: today.toISOString(),
    identityMode: 'self',
    employeeName: profile.name,
    nip: profile.nip,
    position: profile.position,
    taskNumber: '',
    purpose: '',
    village: '',
    villageType: '',
    district: '',
    tripStart: '',
    tripEnd: '',
    titleYear: String(today.getFullYear()),
    titleYearEdited: false,
    reportDate: date,
    place: '',
    activities: [newActivity()],
    documentationPhotos: [],
  };
}

export function duplicateReportDraft(draft: ReportDraft): ReportDraft {
  const now = new Date().toISOString();
  return {
    ...draft,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now,
    updatedAt: now,
    activities: draft.activities.map((activity) => ({ ...activity, id: newActivity().id })),
    documentationPhoto: null,
    documentationPhotos: [],
  };
}

const monthNames = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export function toIndonesianDate(date: Date): string {
  return `${date.getDate()} ${monthNames[date.getMonth()]} ${date.getFullYear()}`;
}

export function parseDate(input: string): Date | null {
  const value = input.trim();
  if (!value) return null;
  const numeric = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (numeric) {
    const date = new Date(Number(numeric[3]), Number(numeric[2]) - 1, Number(numeric[1]));
    return date.getFullYear() === Number(numeric[3]) && date.getMonth() === Number(numeric[2]) - 1 && date.getDate() === Number(numeric[1]) ? date : null;
  }
  const monthIndex = monthNames.findIndex((month) => month.toLowerCase() === value.toLowerCase().split(' ')[1]);
  const named = value.match(/^(\d{1,2})\s+([\p{L}]+)\s+(\d{4})$/u);
  if (named && monthIndex >= 0) {
    const date = new Date(Number(named[3]), monthIndex, Number(named[1]));
    return date.getFullYear() === Number(named[3]) && date.getMonth() === monthIndex && date.getDate() === Number(named[1]) ? date : null;
  }
  return null;
}

export function formatDate(input: string): string {
  const date = parseDate(input);
  return date ? toIndonesianDate(date) : input.trim();
}

export function groupActivitiesByDate(activities: Activity[]): ActivityDateGroup[] {
  const orderedActivities = activities
    .map((activity, index) => ({ activity, index, date: parseDate(activity.date) }))
    .sort((left, right) => (left.date?.getTime() ?? Number.MAX_SAFE_INTEGER)
      - (right.date?.getTime() ?? Number.MAX_SAFE_INTEGER) || left.index - right.index);
  const groups: ActivityDateGroup[] = [];
  orderedActivities.forEach(({ activity, date }) => {
    const dateKey = date
      ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
      : activity.date.trim();
    const currentGroup = groups[groups.length - 1];
    if (currentGroup?.dateKey === dateKey) {
      currentGroup.activities.push(activity);
    } else {
      groups.push({ dateKey, dateLabel: formatDate(activity.date), activities: [activity] });
    }
  });
  return groups;
}

function activityTimeLabel(activity: Activity): string {
  return `${activity.startTime || '-'}${activity.startTime || activity.endTime ? ' - ' : ''}${activity.endTime || ''}`;
}

export function tripDays(report: ReportDraft): number | null {
  const start = parseDate(report.tripStart);
  const end = parseDate(report.tripEnd);
  if (!start || !end || end < start) return null;
  return Math.floor((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000) + 1;
}

export function missingRequired(report: ReportDraft): string[] {
  const missing: string[] = [];
  if (!report.employeeName.trim()) missing.push('nama pegawai');
  if (!report.nip.trim()) missing.push('NIP (isi “-” jika tidak ada)');
  if (!report.position.trim()) missing.push('jabatan');
  if (!report.taskNumber.trim()) missing.push('nomor surat tugas');
  if (!report.purpose.trim()) missing.push('tujuan perjalanan dinas');
  if (report.villageType === '') missing.push('jenis wilayah tujuan');
  if (!(report.village ?? '').trim()) missing.push('nama desa/kelurahan tujuan');
  if (!(report.district ?? '').trim()) missing.push('kecamatan tujuan');
  const tripStart = parseDate(report.tripStart);
  const tripEnd = parseDate(report.tripEnd);
  if (!tripStart) missing.push('tanggal mulai perjalanan');
  if (!tripEnd) missing.push('tanggal akhir perjalanan');
  if (tripStart && tripEnd && tripEnd < tripStart) missing.push('rentang tanggal perjalanan yang benar');
  if (!report.titleYear.trim()) missing.push('tahun pada judul');
  if (!parseDate(report.reportDate)) missing.push('tanggal pembuatan laporan');
  if (!report.place.trim()) missing.push('tempat pembuatan laporan');
  if (!report.activities.length) missing.push('minimal satu rincian kegiatan');
  report.activities.forEach((activity, index) => {
    const activityDate = parseDate(activity.date);
    const start = parseTime(activity.startTime);
    const end = parseTime(activity.endTime);
    const incomplete: string[] = [];
    if (!activityDate) incomplete.push('tanggal');
    if (!start) incomplete.push('jam mulai');
    if (!end) incomplete.push('jam selesai');
    if (!activity.description.trim()) incomplete.push('uraian');
    if (start !== null && end !== null && end < start) incomplete.push('rentang jam yang benar');
    if (activityDate && tripStart && tripEnd && (activityDate < tripStart || activityDate > tripEnd)) incomplete.push('tanggal di dalam periode perjadin');
    if (incomplete.length) missing.push(`rincian kegiatan ${index + 1}: ${incomplete.join(', ')}`);
  });
  return missing;
}

export function destinationTypeLabel(type?: DestinationType | ''): string {
  if (type === '') return '';
  return type === 'kelurahan' ? 'Kelurahan' : 'Desa';
}

export function destinationVillagePlaceholder(type?: DestinationType | ''): string {
  if (type === '') return 'Pilih jenis wilayah terlebih dahulu';
  return type === 'kelurahan' ? 'Contoh: Pematang Kandis' : 'Contoh: Langling';
}

function parseTime(input: string): number | null {
  const match = input.trim().match(/^(\d{1,2})[.:](\d{2})$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function isComplete(report: ReportDraft): boolean {
  return missingRequired(report).length === 0;
}

export function outputFilename(report: ReportDraft, extension: 'pdf' | 'xlsx' | 'docx'): string {
  const safeName = (report.employeeName.trim() || 'Pegawai')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const end = parseDate(report.tripEnd);
  const endLabel = end ? `${String(end.getDate()).padStart(2, '0')}-${String(end.getMonth() + 1).padStart(2, '0')}-${end.getFullYear()}` : 'Tanggal';
  return `Perjadin_${safeName}_${endLabel}.${extension}`;
}

export function reportHtml(report: ReportDraft, options: { scale?: number; includeSignature?: boolean } = {}): string {
  const scale = Math.min(1, Math.max(0.7, options.scale ?? 1));
  const includeSignature = options.includeSignature !== false;
  const layout = createReportWorkbookLayout(report);
  const cellText = (value: string | number | undefined) => value === undefined || value === ''
    ? '&nbsp;'
    : escapeHtml(String(value));
  const activityCell = (value: string | number | undefined, columnIndex: number) => {
    const alignment = columnIndex < 2 || columnIndex >= 3 ? ' center' : '';
    return `<td class="activity-cell${alignment}">${cellText(value)}</td>`;
  };
  const renderRow = (row: (string | number)[], rowIndex: number) => {
    if (rowIndex === 0 || rowIndex === 1) {
      return `<tr class="title"><td colspan="5">${cellText(row[0])}</td></tr>`;
    }
    const activityDateRowSpan = layout.activityDateRows.get(rowIndex);
    if (activityDateRowSpan) {
      return `<tr>
        <td class="activity-cell center" rowspan="${activityDateRowSpan}">${cellText(row[0])}</td>
        ${activityCell(row[1], 1)}
        ${[2, 3, 4].map((columnIndex) => activityCell(row[columnIndex], columnIndex)).join('')}
      </tr>`;
    }
    if (layout.activityDetailRows.has(rowIndex)) {
      return `<tr>${[1, 2, 3, 4].map((columnIndex) => activityCell(row[columnIndex], columnIndex)).join('')}</tr>`;
    }
    if (rowIndex === layout.tableHeaderRow) {
      return `<tr>${row.slice(0, 5).map((value) => `<th class="activity-cell">${cellText(value)}</th>`).join('')}</tr>`;
    }
    if (layout.identityRows.has(rowIndex)) {
      return `<tr class="identity-row"><td colspan="2" class="identity-label">${cellText(row[0])}</td><td colspan="3" class="identity-value">${cellText(row[2])}</td></tr>`;
    }
    if (layout.signatureRows.has(rowIndex)) {
      return `<tr class="signature-row"><td></td><td></td><td></td><td></td><td class="center">${cellText(row[4])}</td></tr>`;
    }
    if (rowIndex === layout.activitySectionTitleRow) {
      return `<tr class="section-title"><td colspan="5">${cellText(row[0])}</td></tr>`;
    }
    if (row.length === 0) {
      return '<tr class="blank-row"><td colspan="5">&nbsp;</td></tr>';
    }
    if (row[1] === 'Kepada Yth.') {
      return `<tr><td></td><td>${cellText(row[1])}</td><td colspan="3">${cellText(row[2])}</td></tr>`;
    }
    if (typeof row[2] === 'string' && /^[23]\. /.test(row[2])) {
      return `<tr><td></td><td></td><td colspan="3">${cellText(row[2])}</td></tr>`;
    }
    if (typeof row[1] === 'string' && row[1].startsWith('Bersama ini saya laporkan')) {
      return `<tr><td></td><td colspan="4">${cellText(row[1])}</td></tr>`;
    }
    if (row[0] === 'Demikian laporan perjalanan dinas ini dibuat, terima kasih.') {
      return `<tr><td colspan="5">${cellText(row[0])}</td></tr>`;
    }
    return `<tr>${[0, 1, 2, 3, 4].map((columnIndex) => `<td>${cellText(row[columnIndex])}</td>`).join('')}</tr>`;
  };
  const totalColumnWidth = layout.columnWidths.reduce((sum, width) => sum + width, 0);
  const columnTags = layout.columnWidths
    .map((width) => `<col style="width:${(width / totalColumnWidth * 100).toFixed(4)}%">`)
    .join('');
  const renderTableRows = (className: string, start: number, end: number) => end > start
    ? `<table class="report ${className}"><colgroup>${columnTags}</colgroup><tbody>${layout.rows.slice(start, end).map((row, offset) => renderRow(row, start + offset)).join('')}</tbody></table>`
    : '';
  const bottomTables = layout.signatureBlockStartRow >= 0
    ? includeSignature
      ? `${renderTableRows('report-bottom', layout.activityEndRow + 1, layout.signatureBlockStartRow)}${renderTableRows('signature-block', layout.signatureBlockStartRow, layout.signatureBlockEndRow + 1)}${renderTableRows('report-bottom', layout.signatureBlockEndRow + 1, layout.rows.length)}`
      : renderTableRows('report-bottom', layout.activityEndRow + 1, layout.signatureBlockStartRow)
    : renderTableRows('report-bottom', layout.activityEndRow + 1, layout.rows.length);
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
    @page { size: A4 landscape; margin: 11.43mm 7.62mm; }
    * { box-sizing: border-box; } body { margin: 0; font: ${11 * scale}pt Calibri, Arial, sans-serif; color: #111; }
    .report { border-collapse: collapse; table-layout: fixed; width: ${100 * scale}%; margin-left: auto; margin-right: auto; }
    .report td, .report th { border: 0; padding: 0 ${2 * scale}px; line-height: ${15 * scale}pt; vertical-align: bottom; text-align: left; font-size: ${11 * scale}pt; }
    .report .title td { font-weight: bold; text-align: center; }
    .report .section-title { font-weight: bold; }
    .report .identity-label { white-space: pre-wrap; }
    .report .identity-row td { vertical-align: top; }
    .report .activity-cell { border: ${scale}px solid #333; padding: ${3 * scale}px ${5 * scale}px; vertical-align: middle; page-break-inside: avoid; }
    .activity-table { page-break-inside: auto; }
    .activity-table thead { display: table-header-group; }
    .activity-table tbody tr { page-break-inside: avoid; break-inside: avoid; }
    .signature-block, .signature-block tr { page-break-inside: avoid; break-inside: avoid; }
    .signature-block .signature-row td { padding-top: ${2.5 * scale}px; padding-bottom: ${2.5 * scale}px; }
    .report th.activity-cell { font-weight: bold; text-align: center; }
    .report .center { text-align: center; }
    .report .blank-row td { height: ${15 * scale}pt; line-height: ${15 * scale}pt; padding: 0; }
  </style></head><body>
    ${layout.tableHeaderRow >= 0
      ? `${renderTableRows('report-top', 0, layout.tableHeaderRow)}
        <table class="report activity-table"><colgroup>${columnTags}</colgroup><thead><tr>${layout.rows[layout.tableHeaderRow].slice(0, 5).map((value) => `<th class="activity-cell">${cellText(value)}</th>`).join('')}</tr></thead><tbody>${layout.rows.slice(layout.tableHeaderRow + 1, layout.activityEndRow + 1).map((row, offset) => renderRow(row, layout.tableHeaderRow + 1 + offset)).join('')}</tbody></table>
        ${bottomTables}`
      : `<table class="report"><colgroup>${columnTags}</colgroup><tbody>${layout.rows.map(renderRow).join('')}</tbody></table>`}
  </body></html>`;
}

export function createWorkbookRows(report: ReportDraft): (string | number)[][] {
  const duration = tripDays(report);
  const activityRows = groupActivitiesByDate(report.activities).flatMap((group, groupIndex) => [
    [groupIndex + 1, group.dateLabel, '', '', ''],
    ...group.activities.map((activity) => [
      '',
      activityTimeLabel(activity),
      activity.description || '-',
      activity.problem.trim() || '-',
      activity.solution.trim() || '-',
    ]),
  ]);
  return [
    ['LAPORAN PERJALANAN DINAS (PERJADIN)'],
    [`TAHUN ${report.titleYear}`],
    [],
    ['', 'Kepada Yth.', '1. Kepala BPS Kabupaten Merangin di Bangko'],
    ['', '', '2. Pejabat Pembuat Komitmen BPS Kab. Merangin di Bangko'],
    ['', '', '3. Kepala Subbagian Umum BPS Kab. Merangin di Bangko'],
    [],
    ['', `Bersama ini saya laporkan Perjalanan Dinas ke ${destinationTypeLabel(report.villageType) || 'Desa'} ${report.village ?? ''}, Kecamatan ${report.district ?? ''} sebagai berikut:`],
    [],
    ['  Nama/NIP', '', `: ${report.employeeName}/${report.nip}`],
    ['  Jabatan', '', `: ${report.position}`],
    ['  No. Surat Tugas pada SPD', '', `: ${report.taskNumber}`],
    ['  Tujuan Perjadin', '', `: ${report.purpose}`],
    ['  Waktu Perjadin/Lama Perjadin', '', `: ${formatDate(report.tripStart)}${report.tripStart !== report.tripEnd ? ` s.d. ${formatDate(report.tripEnd)}` : ''}/${duration ?? '-'} hari`],
    [],
    ['Laporan Hasil Perjalanan Dinas:'],
    ['No', 'Tanggal/Jam', 'Uraian', 'Permasalahan', 'Solusi'],
    ...activityRows,
    [],
    ['Demikian laporan perjalanan dinas ini dibuat, terima kasih.'],
    [],
    ['', '', '', '', `${report.place}, ${formatDate(report.reportDate)}`],
    ['', '', '', '', 'Yang Melakukan Perjadin,'],
    [],
    [],
    [],
    ['', '', '', '', report.employeeName],
    ['', '', '', '', report.nip.trim() === '-' ? '' : `NIP. ${report.nip}`],
  ];
}

export function createReportWorkbookLayout(report: ReportDraft): ReportWorkbookLayout {
  const rows = createWorkbookRows(report);
  const merges: WorkbookMergeRange[] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 4 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 4 } },
  ];
  const identityLabels = new Set([
    '  Nama/NIP',
    '  Jabatan',
    '  No. Surat Tugas pada SPD',
    '  Tujuan Perjadin',
    '  Waktu Perjadin/Lama Perjadin',
  ]);
  const identityRows = new Set<number>();
  rows.forEach((row, rowIndex) => {
    if (identityLabels.has(String(row[0])) && row[1] === '') {
      identityRows.add(rowIndex);
      merges.push({ s: { r: rowIndex, c: 0 }, e: { r: rowIndex, c: 1 } });
    }
  });

  const signatureHeadingRow = rows.findIndex((row) => row[4] === 'Yang Melakukan Perjadin,');
  const signatureBlockStartRow = signatureHeadingRow >= 0 ? signatureHeadingRow - 1 : -1;
  const signatureBlockEndRow = signatureHeadingRow >= 0 ? signatureHeadingRow + 5 : -1;
  const signatureRows = new Set(signatureHeadingRow >= 0
    ? [signatureBlockStartRow, signatureHeadingRow, signatureHeadingRow + 4, signatureHeadingRow + 5]
    : []);
  const activitySectionTitleRow = rows.findIndex((row) => row[0] === 'Laporan Hasil Perjalanan Dinas:');
  const tableHeaderRow = rows.findIndex((row) => row[0] === 'No' && row[1] === 'Tanggal/Jam');
  const activityDateRows = new Map<number, number>();
  const activityDetailRows = new Set<number>();
  let activityEndRow = tableHeaderRow;
  let numberColumnWidth = 'No'.length + 2;
  let dateTimeColumnWidth = 'Tanggal/Jam'.length + 2;

  if (tableHeaderRow >= 0) {
    let nextActivityRow = tableHeaderRow + 1;
    groupActivitiesByDate(report.activities).forEach((group) => {
      const rowSpan = group.activities.length + 1;
      activityDateRows.set(nextActivityRow, rowSpan);
      for (let offset = 1; offset < rowSpan; offset += 1) {
        activityDetailRows.add(nextActivityRow + offset);
      }
      merges.push({
        s: { r: nextActivityRow, c: 0 },
        e: { r: nextActivityRow + rowSpan - 1, c: 0 },
      });
      nextActivityRow += rowSpan;
    });

    const lastActivityRow = nextActivityRow - 1;
    activityEndRow = lastActivityRow;
    const activityRows = rows.slice(tableHeaderRow, lastActivityRow + 1);
    numberColumnWidth = Math.max(6, activityRows
      .reduce((longest, row) => Math.max(longest, String(row[0] ?? '').length), 0) + 2);
    dateTimeColumnWidth = activityRows
      .reduce((longest, row) => Math.max(longest, String(row[1] ?? '').length), 0) + 2;
    const identityLabelWidth = Math.max(...Array.from(identityLabels, (label) => label.length)) + 2;
    dateTimeColumnWidth = Math.max(dateTimeColumnWidth, identityLabelWidth);
  }

  const signatureTextWidths = [
    `${report.place}, ${formatDate(report.reportDate)}`,
    'Yang Melakukan Perjadin,',
    report.employeeName,
    report.nip.trim() === '-' ? '' : `NIP. ${report.nip}`,
  ].map((text) => text.length);
  const targetSignatureColumnWidth = Math.ceil(Math.max(...signatureTextWidths) * 1.25);
  const signatureColumnExtra = Math.min(
    Math.max(0, targetSignatureColumnWidth - 28),
    Math.max(0, 58 - 40),
  );
  const descriptionColumnWidth = 58 - signatureColumnExtra;
  const signatureColumnWidth = 28 + signatureColumnExtra;

  return {
    rows,
    merges,
    columnWidths: [numberColumnWidth, dateTimeColumnWidth, descriptionColumnWidth, 28, signatureColumnWidth],
    tableHeaderRow,
    activityEndRow,
    activityDateRows,
    activityDetailRows,
    identityRows,
    signatureRows,
    signatureBlockStartRow,
    signatureBlockEndRow,
    activitySectionTitleRow,
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] ?? character));
}
