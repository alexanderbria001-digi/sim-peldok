const monthNames = [
  'januari', 'februari', 'maret', 'april', 'mei', 'juni',
  'juli', 'agustus', 'september', 'oktober', 'november', 'desember',
];

function parseReportDate(input) {
  const value = String(input ?? '').trim();
  const numeric = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (numeric) return validDateParts(Number(numeric[3]), Number(numeric[2]), Number(numeric[1]));
  const named = value.match(/^(\d{1,2})\s+([\p{L}]+)\s+(\d{4})$/u);
  if (!named) return null;
  const month = monthNames.indexOf(named[2].toLowerCase());
  return month < 0 ? null : validDateParts(Number(named[3]), month + 1, Number(named[1]));
}

function validDateParts(year, month, day) {
  const value = new Date(Date.UTC(year, month - 1, day));
  if (value.getUTCFullYear() !== year || value.getUTCMonth() !== month - 1 || value.getUTCDate() !== day) return null;
  return value;
}

function isoDate(value) {
  return value.toISOString().slice(0, 10);
}

function todayInJakarta(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (type) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function addBusinessDays(dateIso, count, holidays) {
  const match = String(dateIso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = validDateParts(Number(match[1]), Number(match[2]), Number(match[3]));
  if (!date) return null;
  const blocked = holidays instanceof Set ? holidays : new Set(holidays ?? []);
  let remaining = count;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const day = date.getUTCDay();
    const iso = isoDate(date);
    if (day !== 0 && day !== 6 && !blocked.has(iso)) remaining -= 1;
  }
  return isoDate(date);
}

function reportDeadline(tripEnd, holidays, days = 3) {
  const date = parseReportDate(tripEnd);
  return date ? addBusinessDays(isoDate(date), days, holidays) : null;
}

function isPastDeadline(deadline, now = new Date()) {
  const today = todayInJakarta(now);
  return Boolean(deadline && today > deadline);
}

module.exports = { addBusinessDays, isPastDeadline, isoDate, parseReportDate, reportDeadline, todayInJakarta };
