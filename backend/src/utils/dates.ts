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

export function compareIsoDatesDesc(a: unknown, b: unknown): number {
  return toIsoDateString(b).localeCompare(toIsoDateString(a));
}
