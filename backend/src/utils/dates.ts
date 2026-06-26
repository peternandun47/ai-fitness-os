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
  if (value == null) return '';
  if (typeof value === 'string') {
    return value.includes('T') ? value.slice(0, 10) : value.slice(0, 10);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getUTCFullYear();
    const m = String(value.getUTCMonth() + 1).padStart(2, '0');
    const d = String(value.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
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
