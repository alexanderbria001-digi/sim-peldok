import { parseDate, type DestinationType, type ReportDraft } from './report';

export type CalendarDocumentType = 'perjadin' | 'sk' | 'st';

export type CalendarEntry = {
  id: string;
  ownerUserId: string | null;
  date: string;
  documentType: CalendarDocumentType;
  note: string;
  draftId: string | null;
  village: string;
  villageType?: DestinationType;
  district: string;
  createdAt: string;
  updatedAt: string;
  deleted: boolean;
};

export type CalendarEvent = {
  id: string;
  date: string;
  documentType: CalendarDocumentType;
  title: string;
  detail: string;
  draftId?: string;
  isPlan: boolean;
};

export function calendarDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function calendarDateFromKey(key: string): Date | null {
  const match = key.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return calendarDateKey(date) === key ? date : null;
}

export function reportDateFromCalendarKey(key: string): string {
  const date = calendarDateFromKey(key);
  return date ? `${String(date.getDate()).padStart(2, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${date.getFullYear()}` : '';
}

export function calendarDateLabel(key: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }): string {
  const date = calendarDateFromKey(key);
  return date ? new Intl.DateTimeFormat('id-ID', options).format(date) : key;
}

export function reportCoversDate(startText: string, endText: string, key: string): boolean {
  const start = parseDate(startText);
  const end = parseDate(endText);
  const target = calendarDateFromKey(key);
  if (!start || !end || !target || end < start) return false;
  const targetTime = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  return targetTime >= Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())
    && targetTime <= Date.UTC(end.getFullYear(), end.getMonth(), end.getDate());
}

export function reportActivityHasDate(activities: { date: string }[], key: string): boolean {
  const target = calendarDateFromKey(key);
  if (!target) return false;
  const targetKey = calendarDateKey(target);
  return activities.some((activity) => {
    const parsed = parseDate(activity.date);
    return parsed ? calendarDateKey(parsed) === targetKey : false;
  });
}

export function hasSelfPerjadinOnDate(drafts: ReportDraft[], entries: CalendarEntry[], key: string): boolean {
  const selfDrafts = drafts.filter((draft) => draft.identityMode === 'self');
  if (selfDrafts.some((draft) => reportCoversDate(draft.tripStart, draft.tripEnd, key) || reportActivityHasDate(draft.activities, key))) return true;
  const selfDraftIds = new Set(selfDrafts.map((draft) => draft.id));
  return entries.some((entry) => !entry.deleted
    && entry.documentType === 'perjadin'
    && entry.date === key
    && Boolean(entry.draftId && selfDraftIds.has(entry.draftId)));
}

export function calendarDocumentLabel(type: CalendarDocumentType): string {
  if (type === 'perjadin') return 'Perjadin';
  return type === 'sk' ? 'Surat Keputusan (SK)' : 'Surat Tugas (ST)';
}

export function calendarDocumentShortLabel(type: CalendarDocumentType): string {
  return type === 'perjadin' ? 'PERJADIN' : type.toUpperCase();
}
