import type { TrainingActivityDetail, TrainingCardioDetail, TrainingWhoopDetail, WhoopZoneDurationsMs } from '../../lib/api';
import { capitalizeWords, formatActivityTime, formatPace, sourceLabel } from './utils';

export interface ActivityPropertyRow {
  label: string;
  value: string;
}

export interface WhoopZoneSegment {
  key: string;
  label: string;
  minutes: number;
}

export interface ActivityPropertySection {
  title: string;
  rows: ActivityPropertyRow[];
  zones?: WhoopZoneSegment[];
  compact?: boolean;
}

function pushRow(rows: ActivityPropertyRow[], label: string, value: unknown) {
  if (value == null || value === '') return;
  if (typeof value === 'number' && !Number.isFinite(value)) return;
  if (typeof value === 'boolean') {
    rows.push({ label, value: value ? 'Yes' : 'No' });
    return;
  }
  rows.push({ label, value: String(value) });
}

function isAutoActivityDetail(detail: string): boolean {
  const s = detail.trim();
  if (!s) return true;
  if (s.includes('Add how it felt')) return true;
  return /·\s*strain\s+\d/.test(s) && /·\s*avg\s+\d+\s*bpm/.test(s);
}

function isAutoActivityMeta(meta: string): boolean {
  return /^\d{1,2}:\d{2}\s*·\s*\d+\s*min/.test(meta.trim());
}

function whoopZoneSegments(z: WhoopZoneDurationsMs): WhoopZoneSegment[] {
  const defs: { key: string; label: string; ms: number }[] = [
    { key: 'z0', label: 'Z0', ms: z.zone0Ms },
    { key: 'z1', label: 'Z1', ms: z.zone1Ms },
    { key: 'z2', label: 'Z2', ms: z.zone2Ms },
    { key: 'z3', label: 'Z3', ms: z.zone3Ms },
    { key: 'z4', label: 'Z4', ms: z.zone4Ms },
    { key: 'z5', label: 'Z5', ms: z.zone5Ms },
  ];
  return defs
    .map((d) => ({ key: d.key, label: d.label, minutes: Math.round(d.ms / 60_000) }))
    .filter((d) => d.minutes > 0);
}

function whoopExpandRows(whoop: TrainingWhoopDetail): { rows: ActivityPropertyRow[]; zones?: WhoopZoneSegment[] } {
  const rows: ActivityPropertyRow[] = [];
  pushRow(rows, 'Max HR', whoop.maxHr != null ? `${Math.round(whoop.maxHr)} bpm` : null);
  const zones = whoop.zoneDurations ? whoopZoneSegments(whoop.zoneDurations) : undefined;
  return { rows, zones: zones?.length ? zones : undefined };
}

function cardioSupplementRows(cardio: TrainingCardioDetail): ActivityPropertyRow[] {
  const rows: ActivityPropertyRow[] = [];
  pushRow(rows, 'Name', cardio.name?.trim() || null);
  pushRow(rows, 'Elapsed', cardio.elapsedMin != null && cardio.elapsedMin > 0 ? `${cardio.elapsedMin} min` : null);
  pushRow(rows, 'Max HR', cardio.maxHr != null ? `${Math.round(cardio.maxHr)} bpm` : null);
  pushRow(
    rows,
    'Pace',
    cardio.avgPaceMinPerKm != null ? formatPace(cardio.avgPaceMinPerKm) : null
  );
  pushRow(rows, 'Avg speed', cardio.avgSpeedKmh != null ? `${cardio.avgSpeedKmh} km/h` : null);
  pushRow(rows, 'Max speed', cardio.maxSpeedKmh != null ? `${cardio.maxSpeedKmh} km/h` : null);
  pushRow(rows, 'Elevation', cardio.elevationM != null && cardio.elevationM > 0 ? `${cardio.elevationM} m` : null);
  pushRow(rows, 'Kilojoules', cardio.kilojoules != null ? `${Math.round(cardio.kilojoules)} kJ` : null);
  pushRow(
    rows,
    'Relative effort',
    cardio.relativeEffort != null ? String(Math.round(cardio.relativeEffort)) : null
  );
  pushRow(rows, 'Cadence', cardio.avgCadence != null ? `${Math.round(cardio.avgCadence)} spm` : null);
  pushRow(rows, 'Avg power', cardio.avgWatts != null ? `${Math.round(cardio.avgWatts)} W` : null);
  pushRow(rows, 'Indoor', cardio.indoor != null ? cardio.indoor : null);
  pushRow(rows, 'Commute', cardio.commute != null ? cardio.commute : null);
  pushRow(rows, 'Summary', cardio.summary?.trim() || null);
  return rows;
}

function cardioFullRows(cardio: TrainingCardioDetail): ActivityPropertyRow[] {
  const rows: ActivityPropertyRow[] = [];
  pushRow(rows, 'Sport', capitalizeWords(cardio.sport));
  pushRow(rows, 'Name', cardio.name?.trim() || null);
  pushRow(rows, 'Date', cardio.date);
  pushRow(rows, 'Start', formatActivityTime(cardio.startTimeLocal));
  pushRow(rows, 'Moving time', cardio.durationMin > 0 ? `${cardio.durationMin} min` : null);
  pushRow(rows, 'Elapsed time', cardio.elapsedMin != null && cardio.elapsedMin > 0 ? `${cardio.elapsedMin} min` : null);
  pushRow(rows, 'Distance', cardio.distanceKm != null && cardio.distanceKm > 0 ? `${cardio.distanceKm} km` : null);
  pushRow(rows, 'Avg HR', cardio.avgHr != null ? `${Math.round(cardio.avgHr)} bpm` : null);
  pushRow(rows, 'Max HR', cardio.maxHr != null ? `${Math.round(cardio.maxHr)} bpm` : null);
  pushRow(
    rows,
    'Pace',
    cardio.avgPaceMinPerKm != null ? formatPace(cardio.avgPaceMinPerKm) : null
  );
  pushRow(rows, 'Avg speed', cardio.avgSpeedKmh != null ? `${cardio.avgSpeedKmh} km/h` : null);
  pushRow(rows, 'Max speed', cardio.maxSpeedKmh != null ? `${cardio.maxSpeedKmh} km/h` : null);
  pushRow(rows, 'Elevation', cardio.elevationM != null && cardio.elevationM > 0 ? `${cardio.elevationM} m` : null);
  pushRow(rows, 'Calories', cardio.calories != null ? `${Math.round(cardio.calories)} kcal` : null);
  pushRow(rows, 'Kilojoules', cardio.kilojoules != null ? `${Math.round(cardio.kilojoules)} kJ` : null);
  pushRow(
    rows,
    'Relative effort',
    cardio.relativeEffort != null ? String(Math.round(cardio.relativeEffort)) : null
  );
  pushRow(rows, 'Cadence', cardio.avgCadence != null ? `${Math.round(cardio.avgCadence)} spm` : null);
  pushRow(rows, 'Avg power', cardio.avgWatts != null ? `${Math.round(cardio.avgWatts)} W` : null);
  pushRow(rows, 'Indoor', cardio.indoor != null ? cardio.indoor : null);
  pushRow(rows, 'Commute', cardio.commute != null ? cardio.commute : null);
  pushRow(rows, 'Summary', cardio.summary?.trim() || null);
  return rows;
}

function loggedWorkoutRows(activity: TrainingActivityDetail): ActivityPropertyRow[] {
  const w = activity.workout;
  if (!w) return [];
  const rows: ActivityPropertyRow[] = [];
  pushRow(rows, 'Type', capitalizeWords(w.type));
  pushRow(rows, 'Started', formatActivityTime(w.startedAt));
  pushRow(rows, 'Duration', w.durationMin != null && w.durationMin > 0 ? `${w.durationMin} min` : null);
  pushRow(rows, 'Volume', w.volumeKg > 0 ? `${Math.round(w.volumeKg)} kg` : null);
  pushRow(rows, 'Fatigue', `${w.fatigue}/10`);
  pushRow(rows, 'Session RPE', w.rpeAvg != null ? w.rpeAvg.toFixed(1) : null);
  pushRow(rows, 'Tags', w.tags.length ? w.tags.join(', ') : null);
  pushRow(rows, 'Notes', w.notes?.trim() || null);
  pushRow(rows, 'Log text', w.rawText?.trim() || null);
  const muscles = Object.entries(w.muscleGroups)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${capitalizeWords(k)} (${v})`);
  pushRow(rows, 'Muscle groups', muscles.length ? muscles.join(', ') : null);
  pushRow(rows, 'Exercises', w.exercises.length ? `${w.exercises.length} logged` : null);
  return rows;
}

function overviewRows(activity: TrainingActivityDetail): ActivityPropertyRow[] {
  const rows: ActivityPropertyRow[] = [];
  if (activity.sources.length > 1) {
    pushRow(rows, 'Sources', activity.sources.map(sourceLabel).join(' · '));
  }
  const detail = activity.detail?.trim();
  if (detail && !isAutoActivityDetail(detail)) {
    pushRow(rows, 'Notes', detail);
  }
  const meta = activity.meta?.trim();
  if (meta && !isAutoActivityMeta(meta)) {
    pushRow(rows, 'Meta', meta);
  }
  if (activity.sources.length > 1 && activity.caloriesKcal != null) {
    pushRow(rows, 'Calories (merged)', `${Math.round(activity.caloriesKcal)} kcal`);
  }
  return rows;
}

function isWhoopPrimary(activity: TrainingActivityDetail): boolean {
  return Boolean(activity.whoop && !activity.workout && !activity.cardio);
}

export function buildActivityPropertySections(activity: TrainingActivityDetail): ActivityPropertySection[] {
  const sections: ActivityPropertySection[] = [];
  const whoopPrimary = isWhoopPrimary(activity);

  const overview = overviewRows(activity);
  if (overview.length) sections.push({ title: 'Overview', rows: overview });

  const logged = loggedWorkoutRows(activity);
  if (logged.length) sections.push({ title: 'Logged session', rows: logged });

  if (activity.cardio) {
    const rows = whoopPrimary || activity.whoop ? cardioSupplementRows(activity.cardio) : cardioFullRows(activity.cardio);
    if (rows.length) sections.push({ title: activity.whoop ? 'Strava' : 'Strava / cardio', rows });
  }

  if (activity.whoop) {
    const { rows, zones } = whoopExpandRows(activity.whoop);
    if (rows.length || zones?.length) {
      sections.push({
        title: whoopPrimary ? 'Details' : 'WHOOP',
        rows,
        zones,
        compact: whoopPrimary,
      });
    }
  }

  const linkedWhoop = activity.workout?.whoopLink;
  if (linkedWhoop && !activity.whoop) {
    const { rows, zones } = whoopExpandRows(linkedWhoop);
    if (rows.length || zones?.length) {
      sections.push({ title: 'WHOOP (linked)', rows, zones });
    }
  }

  const linkedStrava = activity.workout?.stravaLink;
  if (linkedStrava && !activity.cardio) {
    const rows: ActivityPropertyRow[] = [];
    pushRow(rows, 'Sport', capitalizeWords(linkedStrava.sport));
    pushRow(rows, 'Name', linkedStrava.name?.trim() || null);
    pushRow(rows, 'Duration', linkedStrava.durationMin > 0 ? `${linkedStrava.durationMin} min` : null);
    pushRow(rows, 'Distance', linkedStrava.distanceKm != null && linkedStrava.distanceKm > 0 ? `${linkedStrava.distanceKm} km` : null);
    pushRow(rows, 'Avg HR', linkedStrava.avgHr != null ? `${Math.round(linkedStrava.avgHr)} bpm` : null);
    pushRow(rows, 'Start', formatActivityTime(linkedStrava.startTimeLocal));
    if (rows.length) sections.push({ title: 'Strava (linked)', rows });
  }

  return sections;
}

export function activityHasExpandableDetail(activity: TrainingActivityDetail): boolean {
  return (
    (activity.workout?.exercises.length ?? 0) > 0 ||
    buildActivityPropertySections(activity).some((s) => s.rows.length > 0 || (s.zones?.length ?? 0) > 0)
  );
}
