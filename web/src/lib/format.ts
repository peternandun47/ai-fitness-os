/** Placeholder for missing values in the UI (hyphen, not an em dash). */
export const UI_EMPTY = '-';

/** Coerce API values that may be serialized as strings (e.g. Postgres decimals). */
export function toNum(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function formatDecimal(value: unknown, fallback = 'n/a'): string {
  const n = toNum(value);
  if (n == null) return fallback;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function formatStrain(value: unknown, fallback = 'n/a'): string {
  return formatDecimal(value, fallback);
}
