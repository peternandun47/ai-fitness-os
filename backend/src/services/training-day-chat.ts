import { query } from '../db/client';
import {
  buildTrainingDay,
  type TrainingDayResponse,
  type TrainingSetDetail,
  type TrainingWorkoutDetail,
} from './training-dashboard';

function dateDaysAgo(isoDate: string, days: number): string {
  const d = new Date(isoDate + 'T12:00:00');
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

function isIsoDateString(value: string): boolean {
  if (value.length !== 10 || value[4] !== '-' || value[7] !== '-') return false;
  const d = new Date(value + 'T12:00:00');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function parseTrainingDate(raw: unknown): string | null {
  if (raw == null || typeof raw !== 'string') return null;
  const trimmed = raw.trim().slice(0, 10);
  return isIsoDateString(trimmed) ? trimmed : null;
}

/** Find YYYY-MM-DD in free text without regex. */
export function findIsoDateInText(text: string): string | null {
  for (let i = 0; i + 10 <= text.length; i++) {
    const candidate = text.slice(i, i + 10);
    if (isIsoDateString(candidate)) return candidate;
  }
  return null;
}

function previousWeekday(anchorIso: string, targetDow: number): string {
  const d = new Date(anchorIso + 'T12:00:00');
  const dow = d.getDay();
  let daysBack = (dow - targetDow + 7) % 7;
  if (daysBack === 0) daysBack = 7;
  return dateDaysAgo(anchorIso, daysBack);
}

const LAST_WEEKDAY_PHRASES: Array<{ phrase: string; dow: number }> = [
  { phrase: 'last sunday', dow: 0 },
  { phrase: 'last monday', dow: 1 },
  { phrase: 'last tuesday', dow: 2 },
  { phrase: 'last wednesday', dow: 3 },
  { phrase: 'last thursday', dow: 4 },
  { phrase: 'last friday', dow: 5 },
  { phrase: 'last saturday', dow: 6 },
];

/**
 * Resolve training day: triage ISO date first, then deterministic phrase/ISO scan.
 * No regex on user text.
 */
export function pickTrainingDateForChat(opts: {
  triageDate?: string | null;
  anchorDate: string;
  userMessage?: string;
}): string | null {
  const fromTriage = parseTrainingDate(opts.triageDate);
  if (fromTriage) return fromTriage;

  const message = opts.userMessage?.trim();
  if (!message) return null;

  const isoInText = findIsoDateInText(message);
  if (isoInText) return isoInText;

  const lower = message.toLowerCase();
  if (lower.includes('yesterday')) return dateDaysAgo(opts.anchorDate, 1);
  if (lower.includes('today')) return opts.anchorDate;

  for (const { phrase, dow } of LAST_WEEKDAY_PHRASES) {
    if (lower.includes(phrase)) return previousWeekday(opts.anchorDate, dow);
  }

  return null;
}

function formatSetExact(set: TrainingSetDetail): string {
  const tags: string[] = [];
  if (set.isWarmup) tags.push('warmup');
  if (set.isFailure) tags.push('failure');
  const tagSuffix = tags.length ? ` (${tags.join(', ')})` : '';
  const load = set.loadKg != null ? `${set.loadKg} kg` : 'bodyweight';
  const reps = set.reps != null ? ` × ${set.reps}` : '';
  const rpe = set.rpe != null ? ` @ RPE ${set.rpe}` : '';
  return `    set ${set.setNumber}: ${load}${reps}${rpe}${tagSuffix}`;
}

function formatWorkoutExact(workout: TrainingWorkoutDetail): string[] {
  const lines = [`  Session: ${workout.type} · ${workout.volumeKg} kg volume`];
  if (!workout.exercises.length) {
    if (workout.rawText?.trim()) {
      lines.push(`  Raw log: ${workout.rawText.trim()}`);
    } else {
      lines.push('  (no structured exercises — only session metadata logged)');
    }
    return lines;
  }

  for (const ex of workout.exercises) {
    lines.push(`  ${ex.name}:`);
    if (!ex.sets.length) {
      lines.push('    (no sets recorded)');
      continue;
    }
    for (const set of ex.sets) {
      lines.push(formatSetExact(set));
    }
  }
  return lines;
}

export function formatTrainingDayForChat(day: TrainingDayResponse): string {
  const lines = [
    `Training day: ${day.date} (${day.dayType})`,
    `Logged activities: ${day.summary.activityCount} · Strength volume: ${day.summary.totalVolumeKg} kg`,
  ];

  if (day.load.strain != null) lines.push(`Strain: ${day.load.strain}`);
  if (day.load.recovery != null) lines.push(`Recovery: ${day.load.recovery}%`);

  const seen = new Set<string>();
  const workouts: TrainingWorkoutDetail[] = [];
  for (const a of day.activities) {
    if (a.workout && !seen.has(a.workout.id)) {
      seen.add(a.workout.id);
      workouts.push(a.workout);
    }
  }

  const strengthWorkouts = workouts.filter(
    (w) => w.exercises.length > 0 || (w.rawText?.trim() && w.type !== 'cardio' && w.type !== 'walk' && w.type !== 'sport')
  );

  if (!strengthWorkouts.length) {
    const other = day.activities.filter((a) => !a.workout || a.cardio);
    if (other.length) {
      lines.push('', 'Other activities:');
      for (const a of other) {
        lines.push(`  - ${a.title}${a.meta ? ` · ${a.meta}` : ''}`);
      }
    } else {
      lines.push('No logged strength or cardio sessions on this date.');
    }
    return lines.join('\n');
  }

  lines.push('', 'Exact logged strength (every set from diary):');
  for (const workout of strengthWorkouts) {
    lines.push(...formatWorkoutExact(workout));
    lines.push('');
  }

  lines.push(
    'Coach: cite only the sets above for this date. Do not round or guess reps/load — 2 kg or 2 reps matters for progression.'
  );

  return lines.join('\n').trim();
}

export async function formatRecentStrengthExactForChat(
  userId: string,
  anchorDate: string,
  limitDays = 3
): Promise<string> {
  const rows = await query<{ log_date: string | Date }>(
    `SELECT DISTINCT dl.log_date
     FROM workouts w
     JOIN daily_logs dl ON dl.id = w.daily_log_id
     WHERE w.user_id = $1
       AND dl.log_date <= $2
       AND w.workout_type NOT IN ('cardio', 'walk', 'sport')
       AND NOT (w.tags @> ARRAY['manual_burn']::text[])
     ORDER BY dl.log_date DESC
     LIMIT $3`,
    [userId, anchorDate, limitDays]
  );

  if (!rows.length) return 'No recent strength sessions logged.';

  const dates = rows.map((r) =>
    typeof r.log_date === 'string' ? r.log_date.slice(0, 10) : r.log_date.toISOString().slice(0, 10)
  );

  const blocks = await Promise.all(
    dates.map(async (d) => formatTrainingDayForChat(await buildTrainingDay(userId, d)))
  );

  return ['Recent strength (exact sets per session day):', ...blocks].join('\n\n');
}

export async function fetchTrainingDayChatBlock(
  userId: string,
  opts: {
    triageDate?: string | null;
    anchorDate: string;
    userMessage?: string;
  }
): Promise<string> {
  const trainingDate = pickTrainingDateForChat({
    triageDate: opts.triageDate,
    anchorDate: opts.anchorDate,
    userMessage: opts.userMessage,
  });

  if (!trainingDate) {
    return 'No training date identified — ask which day (e.g. last Friday, yesterday, or YYYY-MM-DD).';
  }

  const day = await buildTrainingDay(userId, trainingDate);
  return formatTrainingDayForChat(day);
}
