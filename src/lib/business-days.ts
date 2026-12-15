import holidaySeed from '../data/holidays.json';
import { parseDate } from './report';

const monthNames = [
  'januari', 'februari', 'maret', 'april', 'mei', 'juni',
  'juli', 'agustus', 'september', 'oktober', 'november', 'desember',
];

export function isoDate(value: Date) {
  return value.toISOString().slice(0, 10);
}

export function todayInJakarta(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addBusinessDays(dateIso: string, count: number, holidays: Iterable<string>) {
  const match = dateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) return null;
  const blocked = new Set(holidays);
  let remaining = count;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const weekday = date.getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !blocked.has(isoDate(date))) remaining -= 1;
  }
  return isoDate(date);
}

export function reportDeadline(tripEnd: string, holidays: Iterable<string>, days = 3) {
  const date = parseDate(tripEnd);
  return date ? addBusinessDays(isoDate(date), days, holidays) : null;
}

export function effectiveDraftDeadline(tripEnd: string, restoredAt: string | null | undefined, holidays: Iterable<string>) {
  const calendar = new Set(holidays);
  const original = reportDeadline(tripEnd, calendar);
  if (!restoredAt) return original;
  const restored = new Date(restoredAt);
  if (Number.isNaN(restored.getTime())) return original;
  const recovery = addBusinessDays(todayInJakarta(restored), 3, calendar);
  return original && (!recovery || original > recovery) ? original : recovery;
}

export function isPastDeadline(deadline: string | null, now = new Date()) {
  return Boolean(deadline && todayInJakarta(now) > deadline);
}

export const nationalHolidaySeed = holidaySeed.holidays.map((holiday) => ({
  date: holiday.date,
  name: holiday.name,
  kind: 'national' as const,
  source: 'SKB 3 Menteri 2026/2027',
}));

export function reportDateToIso(input: string) {
  const date = parseDate(input);
  return date ? isoDate(date) : null;
}

export function monthName(index: number) {
  return monthNames[index] ?? '';
}
