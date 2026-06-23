import type { WearableDailyMetrics } from '@ai-fitness-os/shared';
import type { WhoopWorkoutDetail } from './whoop-detail';

/** Calendar date in the member's WHOOP timezone (YYYY-MM-DD). */
export function whoopMetricDate(iso: string, timezoneOffset?: string | null): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.split('T')[0];

  const m = timezoneOffset?.match(/^([+-])(\d{2}):(\d{2})$/);
  if (!m) {
    return iso.split('T')[0];
  }

  const sign = m[1] === '+' ? 1 : -1;
  const offsetMin = sign * (Number(m[2]) * 60 + Number(m[3]));
  const local = new Date(d.getTime() + offsetMin * 60_000);
  const y = local.getUTCFullYear();
  const mo = String(local.getUTCMonth() + 1).padStart(2, '0');
  const day = String(local.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${day}`;
}

/** WHOOP day strain from the physiological cycle — never sum per-activity strains. */
export function resolveDisplayStrain(
  cycleStrain: number | null | undefined,
  _workouts?: Array<{ strain: number | null }>
): number | null {
  if (cycleStrain == null || !Number.isFinite(cycleStrain)) return null;
  return Math.round(Number(cycleStrain) * 10) / 10;
}

/** Sum of workout strains — diagnostic only; not the WHOOP day score. */
export function sumWorkoutStrains(workouts: Array<{ strain: number | null }>): number | null {
  const values = workouts
    .map((w) => w.strain)
    .filter((s): s is number => s != null && Number.isFinite(s));
  if (!values.length) return null;
  return Math.round(values.reduce((sum, s) => sum + s, 0) * 10) / 10;
}

export function enrichWearableStrain(
  wearable: WearableDailyMetrics | null,
  _workouts: WhoopWorkoutDetail[] = []
): WearableDailyMetrics | null {
  if (!wearable) return null;
  const strain = resolveDisplayStrain(wearable.strainScore);
  if (strain == null || strain === wearable.strainScore) return wearable;
  return { ...wearable, strainScore: strain };
}
