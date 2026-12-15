export type Activity = {
  id: string;
  date: string;
  dateAuto?: boolean;
  startTime: string;
  endTime: string;
  description: string;
  descriptionTemplate?: ActivityDescriptionTemplate;
  descriptionOption?: ActivityDescriptionOption;
  descriptionEditable?: boolean;
  descriptionManual?: boolean;
  problem: string;
  solution: string;
};

export type ActivityDescriptionTemplate = 'destination' | 'accompaniment' | 'ishoma' | 'resumption' | 'return' | 'custom';
export type ActivityDescriptionOption = 'default' | 'evaluation' | 'updating' | 'supervised_updating' | 'return_home' | 'custom';
export type ActivityDescriptionOptionItem = { value: ActivityDescriptionOption; label: string };

export type ActivityDateGroup = {
  dateKey: string;
  dateLabel: string;
  activities: Activity[];
};

export type DestinationType = 'desa' | 'kelurahan';
export type TripActivityType = 'pengawasan_pencacahan' | 'pencacahan' | 'pemutakhiran' | 'pengawasan_pemutakhiran';
export type PdfOrientation = 'landscape' | 'portrait';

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
  activityType?: TripActivityType | '';
  purpose: string;
  village: string;
  villageType?: DestinationType | '';
  district: string;
  purposeStart?: string;
  purposeEnd?: string;
  tripStart: string;
  tripEnd: string;
  titleYear: string;
  titleYearEdited: boolean;
  reportDate: string;
  place: string;
  activities: Activity[];
  activityTemplateVersion?: number;
  documentationPhoto?: DocumentationPhoto | null;
  documentationPhotos?: DocumentationPhoto[];
  pdfOrientation?: PdfOrientation;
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

export function newActivity(date = '', descriptionTemplate: ActivityDescriptionTemplate = 'custom', dateAuto = !date): Activity {
  const defaultOption = activityOptionsForTemplate(descriptionTemplate)[0];
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    date,
    dateAuto,
    startTime: '',
    endTime: '',
    description: descriptionTemplate === 'ishoma' ? 'Ishoma' : defaultOption?.label ?? '',
    descriptionTemplate,
    descriptionOption: 'default',
    descriptionEditable: false,
    descriptionManual: false,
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
    activityType: '',
    purpose: '',
    village: '',
    villageType: '',
    district: '',
    purposeStart: '',
    purposeEnd: '',
    tripStart: '',
    tripEnd: '',
    titleYear: String(today.getFullYear()),
    titleYearEdited: false,
    reportDate: date,
    place: '',
    activities: [newActivity('', 'destination')],
    activityTemplateVersion: 1,
    documentationPhotos: [],
    pdfOrientation: 'landscape',
  };
}

export function getPdfOrientation(report: Pick<ReportDraft, 'pdfOrientation'>): PdfOrientation {
  return report.pdfOrientation === 'portrait' ? 'portrait' : 'landscape';
}

export function getSignatureBlockWidthPoints(report: ReportDraft, scale = 1): number {
  const signatureLines = [
    `${report.place}, ${formatDate(report.reportDate)}`,
    'Yang Melakukan Perjadin,',
    report.employeeName,
    report.nip.trim() === '-' ? '' : `NIP. ${report.nip}`,
  ];
  const longestLine = Math.max(1, ...signatureLines.map((line) => line.length));
  const pageWidth = getPdfOrientation(report) === 'portrait' ? 595.28 : 841.89;
  const contentWidth = pageWidth - 43.2;
  const estimatedTextWidth = Math.ceil(longestLine * 11 * scale * 0.64 + 16);
  return Math.min(contentWidth, Math.max(96, estimatedTextWidth));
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

export function parseDate(input: string | undefined | null): Date | null {
  const value = input?.trim() ?? '';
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

export function formatDate(input: string | undefined | null): string {
  const date = parseDate(input);
  return date ? toIndonesianDate(date) : input?.trim() ?? '';
}

export function tripActivityTypeLabel(type: TripActivityType | '' | undefined): string {
  if (type === 'pengawasan_pencacahan') return 'Pengawasan Pencacahan';
  if (type === 'pencacahan') return 'Pencacahan';
  if (type === 'pemutakhiran') return 'Pemutakhiran';
  if (type === 'pengawasan_pemutakhiran') return 'Pengawasan Pemutakhiran';
  return '';
}

export function formatTripPurpose(report: Pick<ReportDraft, 'activityType' | 'purpose' | 'purposeStart' | 'purposeEnd'>): string {
  const activityType = tripActivityTypeLabel(report.activityType);
  const activityName = report.purpose.trim();
  const start = report.purposeStart?.trim() ? formatDate(report.purposeStart) : '';
  const end = report.purposeEnd?.trim() ? formatDate(report.purposeEnd) : '';
  const period = start && end
    ? ` pada ${start} s.d. ${end}`
    : start || end
      ? ` pada ${start || end}`
      : '';
  return `Melaksanakan ${[activityType, activityName].filter(Boolean).join(' ')}${period}`;
}

function activityOptionsForTemplate(template?: ActivityDescriptionTemplate, activityName = ''): ActivityDescriptionOptionItem[] {
  if (template === 'accompaniment' || template === 'resumption') {
    if (template === 'accompaniment') {
      const name = activityName.trim() || 'nama_kegiatan';
      return [
        { value: 'default', label: `Melakukan pencacahan ${name}` },
        { value: 'evaluation', label: `Melakukan pengawasan pencacahan ${name}` },
        { value: 'updating', label: `Melakukan pemutakhiran ${name}` },
        { value: 'supervised_updating', label: `Melakukan pengawasan pemutakhiran ${name}` },
      ];
    }
    return [
      { value: 'default', label: 'Melanjutkan pendampingan pencacahan' },
      { value: 'evaluation', label: 'Evaluasi pencacahan' },
    ];
  }
  if (template === 'return') {
    return [
      { value: 'default', label: 'Perjalanan pulang ke kantor BPS Kabupaten Merangin' },
      { value: 'return_home', label: 'Perjalanan Pulang' },
    ];
  }
  return [];
}

export function getActivityDescriptionOptions(activity: Activity, activityName = ''): ActivityDescriptionOptionItem[] {
  return activityOptionsForTemplate(activity.descriptionTemplate, activityName);
}

export function normalizeActivityTemplates(report: ReportDraft): ReportDraft {
  if (report.activityTemplateVersion === 1) {
    return {
      ...report,
      activities: report.activities.map((activity) => ({
        ...activity,
        descriptionOption: activity.descriptionOption ?? 'default',
        descriptionEditable: activity.descriptionEditable ?? false,
        descriptionManual: activity.descriptionManual ?? Boolean(activity.descriptionEditable),
      })),
    };
  }

  const templatesByOrder: ActivityDescriptionTemplate[] = ['destination', 'accompaniment', 'ishoma', 'resumption', 'return'];
  const preserveCompletedText = isComplete(report);
  const activities = report.activities.map((activity, index) => {
    const positionalTemplate = templatesByOrder[index] ?? 'custom';
    const template = activity.descriptionTemplate && activity.descriptionTemplate !== 'custom'
      ? activity.descriptionTemplate
      : positionalTemplate;
    const options = activityOptionsForTemplate(template, report.purpose);
    const matchingOption = options.find((option) => option.label === activity.description.trim());
    const selectedOption = activity.description.trim()
      ? matchingOption?.value ?? 'custom'
      : options.some((option) => option.value === activity.descriptionOption)
        ? activity.descriptionOption!
        : 'default';
    const defaultLabel = options.find((option) => option.value === selectedOption)?.label;
    const description = activity.description.trim()
      ? activity.description
      : template === 'ishoma'
        ? 'Ishoma'
        : template === 'destination' && !preserveCompletedText
          ? ''
          : defaultLabel ?? '';
    return {
      ...activity,
      descriptionTemplate: template,
      description: template === 'destination' && !preserveCompletedText && !activity.descriptionEditable && !activity.descriptionManual ? '' : description,
      descriptionOption: selectedOption,
      descriptionEditable: activity.descriptionEditable ?? false,
      descriptionManual: activity.descriptionManual ?? Boolean(activity.descriptionEditable),
    };
  });
  return { ...report, activityTemplateVersion: 1, activities };
}

export function nextActivityTemplate(activities: Activity[]): ActivityDescriptionTemplate {
  const nextTemplate = (['accompaniment', 'ishoma', 'resumption', 'return'] as const)
    .find((template) => !activities.some((activity) => activity.descriptionTemplate === template));
  return nextTemplate ?? 'custom';
}

export function reportActivityDescription(
  report: Pick<ReportDraft, 'activities' | 'villageType' | 'village' | 'district' | 'purpose'>,
  activity: Activity,
): string {
  const template = activity.descriptionTemplate ?? (report.activities[0]?.id === activity.id ? 'destination' : 'custom');
  if (activity.descriptionEditable || activity.descriptionManual || template === 'custom') return activity.description;
  if (template === 'destination') {
    if (activity.description.trim()) return activity.description;
    const villageType = destinationTypeLabel(report.villageType) || 'Desa';
    const village = report.village.trim() || 'tujuan';
    const district = report.district.trim() || 'tujuan';
    return `Perjalanan menuju ${villageType} ${village}, Kecamatan ${district}`;
  }
  const options = activityOptionsForTemplate(template, report.purpose);
  if (activity.descriptionOption === 'custom') return activity.description;
  const selectedOption = options.find((option) => option.value === (activity.descriptionOption ?? 'default'));
  if (selectedOption) return selectedOption.label;
  if (activity.description.trim()) return activity.description;
  if (template === 'ishoma') return 'Ishoma';
  return options[0]?.label ?? activity.description;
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

export function tripDays(report: Pick<ReportDraft, 'tripStart' | 'tripEnd'>): number | null {
  const start = parseDate(report.tripStart);
  const end = parseDate(report.tripEnd);
  if (!start || !end || end < start) return null;
  return Math.floor((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000) + 1;
}

function reportDateKey(value: string): string | null {
  const date = parseDate(value);
  if (!date) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function reportDateValue(date: Date): string {
  return `${String(date.getDate()).padStart(2, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${date.getFullYear()}`;
}

export function tripDateValues(report: Pick<ReportDraft, 'tripStart' | 'tripEnd'>): string[] {
  const start = parseDate(report.tripStart);
  const days = tripDays(report);
  if (!start || !days) return [];
  return Array.from({ length: days }, (_, index) => reportDateValue(
    new Date(start.getFullYear(), start.getMonth(), start.getDate() + index, 12),
  ));
}

export function suggestedActivityDate(report: Pick<ReportDraft, 'tripStart' | 'tripEnd' | 'activities'>): string {
  const dates = tripDateValues(report);
  if (!dates.length) return report.tripStart;
  const counts = new Map(dates.map((date) => [reportDateKey(date)!, 0]));
  report.activities.forEach((activity) => {
    const key = reportDateKey(activity.date);
    if (key && counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return dates.reduce((leastUsed, date) => {
    const leastCount = counts.get(reportDateKey(leastUsed)!) ?? 0;
    const dateCount = counts.get(reportDateKey(date)!) ?? 0;
    return dateCount < leastCount ? date : leastUsed;
  }, dates[0]);
}

export function synchronizeActivityDatesWithTrip(report: ReportDraft): ReportDraft {
  const start = parseDate(report.tripStart);
  if (!start) return report;
  const startValue = reportDateValue(start);
  const end = parseDate(report.tripEnd);
  if (!end) {
    return {
      ...report,
      activities: report.activities.map((activity) => activity.dateAuto === true || !activity.date
        ? { ...activity, date: startValue, dateAuto: true }
        : { ...activity, dateAuto: false }),
    };
  }
  if (end < start) return report;

  const dates = tripDateValues(report);
  if (dates.length === 1) {
    return { ...report, activities: report.activities.map((activity) => ({ ...activity, date: startValue, dateAuto: true })) };
  }

  const startKey = reportDateKey(startValue)!;
  const endKey = reportDateKey(reportDateValue(end))!;
  const manualActivities: Activity[] = [];
  const automaticActivities: Activity[] = [];
  report.activities.forEach((activity) => {
    const key = reportDateKey(activity.date);
    const hasManualDate = activity.dateAuto === false || (activity.dateAuto === undefined && Boolean(activity.date.trim()));
    if (hasManualDate && key && key >= startKey && key <= endKey) {
      manualActivities.push({ ...activity, dateAuto: false });
    } else {
      automaticActivities.push({ ...activity, dateAuto: true });
    }
  });

  const manuallyCoveredDates = new Set(manualActivities.map((activity) => reportDateKey(activity.date)));
  const uncoveredDates = dates.filter((date) => !manuallyCoveredDates.has(reportDateKey(date)));
  const templateActivities = [...report.activities];
  while (automaticActivities.length < uncoveredDates.length) {
    const addedActivity = newActivity('', nextActivityTemplate(templateActivities), true);
    automaticActivities.push(addedActivity);
    templateActivities.push(addedActivity);
  }

  const automaticCountsByDate = dates.map((date) => manuallyCoveredDates.has(reportDateKey(date)) ? 0 : 1);
  for (let index = 0; index < automaticActivities.length - uncoveredDates.length; index += 1) {
    automaticCountsByDate[index % dates.length] += 1;
  }
  const scheduledDates = dates.flatMap((date, index) => Array.from({ length: automaticCountsByDate[index] }, () => date));
  const scheduledAutomatic = automaticActivities.map((activity, index) => ({
    ...activity,
    date: scheduledDates[index],
    dateAuto: true,
  }));
  const scheduledById = new Map(scheduledAutomatic.map((activity) => [activity.id, activity]));
  const manualById = new Map(manualActivities.map((activity) => [activity.id, activity]));
  const activityOrder = report.activities.map((activity) => manualById.get(activity.id) ?? scheduledById.get(activity.id));
  const additionalActivities = scheduledAutomatic.filter((activity) => !report.activities.some((current) => current.id === activity.id));
  return { ...report, activities: [...activityOrder.filter((activity): activity is Activity => Boolean(activity)), ...additionalActivities] };
}

export function missingRequired(report: ReportDraft): string[] {
  const missing: string[] = [];
  if (!report.employeeName.trim()) missing.push('nama pegawai');
  if (!report.nip.trim()) missing.push('NIP (isi “-” jika tidak ada)');
  if (!report.position.trim()) missing.push('jabatan');
  if (!report.taskNumber.trim()) missing.push('nomor surat tugas');
  if (!report.activityType) missing.push('jenis kegiatan');
  if (!report.purpose.trim()) missing.push('nama kegiatan');
  if (report.villageType === '') missing.push('jenis wilayah tujuan');
  if (!(report.village ?? '').trim()) missing.push('nama desa/kelurahan tujuan');
  if (!(report.district ?? '').trim()) missing.push('kecamatan tujuan');
  const tripStart = parseDate(report.tripStart);
  const tripEnd = parseDate(report.tripEnd);
  const purposeStart = parseDate(report.purposeStart);
  const purposeEnd = parseDate(report.purposeEnd);
  if (report.purposeStart?.trim() && !purposeStart) missing.push('tanggal mulai kegiatan yang benar');
  if (report.purposeEnd?.trim() && !purposeEnd) missing.push('tanggal akhir kegiatan yang benar');
  if (purposeStart && purposeEnd && purposeEnd < purposeStart) missing.push('rentang tanggal kegiatan pada tujuan perjadin yang benar');
  if (!tripStart) missing.push('tanggal mulai perjadin');
  if (!tripEnd) missing.push('tanggal akhir perjadin');
  if (tripStart && tripEnd && tripEnd < tripStart) missing.push('rentang Waktu Perjadin yang benar');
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
    if (!reportActivityDescription(report, activity).trim()) incomplete.push('uraian');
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

export function reportHtml(report: ReportDraft, options: { scale?: number; includeSignature?: boolean; forceSignaturePageBreak?: boolean; activityOnly?: boolean; throughActivityOnly?: boolean; throughSignatureOnly?: boolean } = {}, preparedLayout?: ReportWorkbookLayout): string {
  const scale = Math.min(1, Math.max(0.7, options.scale ?? 1));
  const includeSignature = options.includeSignature !== false;
  const orientation = getPdfOrientation(report);
  const layout = preparedLayout ?? createReportWorkbookLayout(report);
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
  const renderPortraitSignatureTable = (start: number, end: number) => {
    const contentWidth = 595.28 - 43.2;
    const widthPercent = Math.min(100, getSignatureBlockWidthPoints(report, scale) / contentWidth * 100);
    const rows = layout.rows.slice(start, end).map((row) => row.length === 0
      ? '<tr class="blank-row"><td>&nbsp;</td></tr>'
      : `<tr class="signature-row"><td class="center">${cellText(row[4])}</td></tr>`).join('');
    return `<table class="report signature-block signature-block-portrait" style="width:${widthPercent.toFixed(3)}%"><colgroup><col style="width:100%"></colgroup><tbody>${rows}</tbody></table>`;
  };
  const activityTable = layout.tableHeaderRow >= 0
    ? `<table class="report activity-table"><colgroup>${columnTags}</colgroup><thead><tr>${layout.rows[layout.tableHeaderRow].slice(0, 5).map((value) => `<th class="activity-cell">${cellText(value)}</th>`).join('')}</tr></thead><tbody>${layout.rows.slice(layout.tableHeaderRow + 1, layout.activityEndRow + 1).map((row, offset) => renderRow(row, layout.tableHeaderRow + 1 + offset)).join('')}</tbody></table>`
    : '';
  const signatureTable = layout.signatureBlockStartRow >= 0
    ? orientation === 'portrait'
      ? renderPortraitSignatureTable(layout.signatureBlockStartRow, layout.signatureBlockEndRow + 1)
      : renderTableRows('signature-block', layout.signatureBlockStartRow, layout.signatureBlockEndRow + 1)
    : '';
  const bottomTables = layout.signatureBlockStartRow >= 0
    ? includeSignature
      ? `${renderTableRows('report-bottom', layout.activityEndRow + 1, layout.signatureBlockStartRow)}${signatureTable}${renderTableRows('report-bottom', layout.signatureBlockEndRow + 1, layout.rows.length)}`
      : renderTableRows('report-bottom', layout.activityEndRow + 1, layout.signatureBlockStartRow)
    : renderTableRows('report-bottom', layout.activityEndRow + 1, layout.rows.length);
  const documentContent = options.activityOnly
    ? activityTable
    : options.throughActivityOnly && layout.tableHeaderRow >= 0
      ? `${renderTableRows('report-top', 0, layout.tableHeaderRow)}${activityTable}`
      : options.throughSignatureOnly && layout.tableHeaderRow >= 0 && layout.signatureBlockStartRow >= 0
        ? `${renderTableRows('report-top', 0, layout.tableHeaderRow)}${activityTable}${renderTableRows('report-bottom', layout.activityEndRow + 1, layout.signatureBlockStartRow)}${signatureTable}`
    : layout.tableHeaderRow >= 0
      ? `${renderTableRows('report-top', 0, layout.tableHeaderRow)}${activityTable}${bottomTables}`
      : `<table class="report"><colgroup>${columnTags}</colgroup><tbody>${layout.rows.map(renderRow).join('')}</tbody></table>`;
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
    @page { size: A4 ${orientation}; margin: 11.43mm 7.62mm; }
    * { box-sizing: border-box; } body { margin: 0; font: ${11 * scale}pt Calibri, Arial, sans-serif; color: #111; }
    .report { border-collapse: collapse; table-layout: fixed; width: ${100 * scale}%; margin-left: auto; margin-right: auto; }
    .report td, .report th { border: 0; padding: 0 ${2 * scale}px; line-height: ${15 * scale}pt; vertical-align: bottom; text-align: left; font-size: ${11 * scale}pt; }
    .report .title td { font-weight: bold; text-align: center; }
    .report .section-title { font-weight: bold; }
    .report .identity-label { white-space: pre-wrap; }
    .report .identity-row td { vertical-align: top; }
    .report .activity-cell { border: ${scale}px solid #333; padding: ${3 * scale}px ${5 * scale}px; vertical-align: middle; page-break-inside: avoid; }
    .activity-table { page-break-inside: avoid; break-inside: avoid; }
    .activity-table thead { display: table-header-group; }
    .activity-table tbody tr { page-break-inside: avoid; break-inside: avoid; }
    .signature-block { page-break-before: ${options.forceSignaturePageBreak ? 'always' : 'auto'}; break-before: ${options.forceSignaturePageBreak ? 'page' : 'auto'}; page-break-inside: avoid; break-inside: avoid; }
    .signature-block-portrait { margin-left: auto; margin-right: 0; }
    .signature-block-portrait td { overflow-wrap: anywhere; word-break: break-word; }
    .signature-block tr { page-break-inside: avoid; break-inside: avoid; }
    .signature-block .signature-row td { padding-top: ${2.5 * scale}px; padding-bottom: ${2.5 * scale}px; }
    .report th.activity-cell { font-weight: bold; text-align: center; }
    .report .center { text-align: center; }
    .report .blank-row td { height: ${15 * scale}pt; line-height: ${15 * scale}pt; padding: 0; }
  </style></head><body>${documentContent}</body></html>`;
}

export function createWorkbookRows(report: ReportDraft): (string | number)[][] {
  const duration = tripDays(report);
  const activityRows = groupActivitiesByDate(report.activities).flatMap((group, groupIndex) => [
    [groupIndex + 1, group.dateLabel, '', '', ''],
    ...group.activities.map((activity) => [
      '',
      activityTimeLabel(activity),
      reportActivityDescription(report, activity) || '-',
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
    ['  Tujuan Perjadin', '', `: ${formatTripPurpose(report)}`],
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
