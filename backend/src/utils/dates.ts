/** Normalize pg timestamptz / ISO strings / Date objects to an ISO-like string. */
export function toTimestampString(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === 'string') {
    const s = value.trim();
    return s || null;
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  const s = String(value).trim();
  return s || null;
}

/** Normalize pg DATE / ISO strings / Date objects to YYYY-MM-DD. */
export function toIsoDateString(value: unknown): string {
  return parseCalendarDate(value);
}

/** Calendar date only (birthdays, goal deadlines) — never shift by timezone. */
export function parseCalendarDate(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    return match ? match[1] : trimmed.slice(0, 10);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, '0');
    const d = String(value.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

/** Calendar date for a DB value in the athlete's IANA timezone (fixes pg DATE → UTC Date off-by-one). */
export function toAthleteDateString(value: unknown, timezone: string): string {
  if (value == null) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const ts = toTimestampString(trimmed);
    if (ts) return localDateInTimezone(new Date(ts), timezone);
    return trimmed.slice(0, 10);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return localDateInTimezone(value, timezone);
  }
  return String(value).slice(0, 10);
}

/** HH:mm in the athlete's timezone from a timestamptz / ISO string. */
export function localTimeInTimezone(value: unknown, timezone: string): string | null {
  const ts = toTimestampString(value);
  if (!ts) return null;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const hour = parts.find((p) => p.type === 'hour')?.value;
  const minute = parts.find((p) => p.type === 'minute')?.value;
  if (!hour || !minute) return null;
  return `${Number(hour)}:${minute}`;
}

/** Calendar date (YYYY-MM-DD) for a moment in the given IANA timezone. */
export function localDateInTimezone(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Add days to a YYYY-MM-DD string (timezone-neutral calendar math). */
export function addDaysIso(iso: string, days: number): string {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function compareIsoDatesDesc(a: unknown, b: unknown): number {
  return toIsoDateString(b).localeCompare(toIsoDateString(a));
}
