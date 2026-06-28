import { titleCaseWords, underscoreToSpace } from '@ai-fitness-os/shared';
import { query, queryOne } from '../db/client';
import { resolveLatestWeightKg } from './ledger';
import { getUserTimezone, resolveAthleteLocalDate } from '../utils/athlete-date';
import { localDateInTimezone, toIsoDateString } from '../utils/dates';

export interface ProfileTimelineEvent {
  id: string;
  date: string;
  type: 'onboarding' | 'phase' | 'weight' | 'weekly_review' | 'target_change';
  title: string;
  summary: string;
  metrics: Array<{ label: string; value: string }>;
  tone: 'neutral' | 'positive' | 'warning';
}

export interface ProfileTimelineWeightPoint {
  date: string;
  kg: number;
}

export interface ProfileTimelineTarget {
  weightKg: number | null;
  setAt: string | null;
  lastUpdatedAt: string | null;
  targetDate: string | null;
  projectedAt: string | null;
  weeklyRateKg: number | null;
  paceSource: 'goal_date' | 'trend' | 'default' | null;
  history: Array<{ date: string; weightKg: number; phaseType: string }>;
}

const TIMELINE_MONTHS_PAST = 2;
const TIMELINE_MONTHS_FUTURE = 1;
/** Extend chart end to goal date when it falls within this many months ahead. */
const TIMELINE_GOAL_DATE_CAP_MONTHS = 3;
const TIMELINE_WEEK_LIMIT = 13;

export interface ProfileTimelinePhaseBand {
  id: string;
  phaseType: string;
  label: string;
  startDate: string;
  endDate: string;
  targetWeightKg: number | null;
  isActive: boolean;
}

export interface ProfileTimelineRange {
  start: string;
  end: string;
  today: string;
  months: number;
  pastMonths: number;
  futureMonths: number;
}

export interface ProfileTimelineResponse {
  events: ProfileTimelineEvent[];
  weightSeries: ProfileTimelineWeightPoint[];
  weightProjection: ProfileTimelineWeightPoint[];
  targetWeightKg: number | null;
  currentWeightKg: number | null;
  phaseType: string | null;
  target: ProfileTimelineTarget;
  range: ProfileTimelineRange;
  phaseBands: ProfileTimelinePhaseBand[];
  summary: {
    weightTrendKg: number | null;
    toTargetKg: number | null;
    progressPct: number | null;
    weeksTracked: number;
    weightDays: number;
  };
  latestWeeklyReview: ProfileTimelineEvent | null;
}

export async function buildProfileTimeline(
  userId: string,
  weekLimit = TIMELINE_WEEK_LIMIT
): Promise<ProfileTimelineResponse> {
  const timezone = await getUserTimezone(userId);
  const today = await resolveAthleteLocalDate(userId);
  const rangeStart = addMonthsIso(today, -TIMELINE_MONTHS_PAST);
  let rangeEnd = addMonthsIso(today, TIMELINE_MONTHS_FUTURE);

  const [user, activeGoal, phases, weights, reviews, targetChanges] = await Promise.all([
    queryOne<{ onboarding_completed_at: string | null }>(
      'SELECT onboarding_completed_at FROM users WHERE id = $1',
      [userId]
    ),
    queryOne<{
      phase_type: string;
      target_weight_kg: string | null;
      start_date: string;
      updated_at: string;
      end_date: string | null;
    }>(
      `SELECT phase_type, target_weight_kg, start_date, updated_at, end_date
       FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1`,
      [userId]
    ),
    query<{
      id: string;
      phase_type: string;
      start_date: string;
      end_date: string | null;
      target_weight_kg: string | null;
      primary_goal_notes: string | null;
      is_active: boolean;
    }>(
      `SELECT id, phase_type, start_date, end_date, target_weight_kg, primary_goal_notes, is_active
       FROM goals_phases
       WHERE user_id = $1
         AND start_date <= CURRENT_DATE
         AND (end_date IS NULL OR end_date >= $2::date)
       ORDER BY start_date ASC`,
      [userId, rangeStart]
    ),
    query<{ weight_kg: string; logged_at: string; source: string }>(
      `SELECT weight_kg, logged_at, source FROM bodyweight_logs
       WHERE user_id = $1 AND logged_at::date >= $2::date AND source = 'manual'
       ORDER BY logged_at DESC`,
      [userId, rangeStart]
    ),
    query<{
      id: string;
      week_start_date: string;
      summary_text: string | null;
      metrics_json: Record<string, unknown>;
      adjustments_json: Record<string, unknown>;
      approved_at: string | null;
    }>(
      `SELECT id, week_start_date, summary_text, metrics_json, adjustments_json, approved_at
       FROM weekly_reviews WHERE user_id = $1 ORDER BY week_start_date DESC LIMIT $2`,
      [userId, weekLimit]
    ),
    query<{ effective_date: string; calories_kcal: number; reason: string | null }>(
      `SELECT effective_date, calories_kcal, reason FROM planned_targets
       WHERE user_id = $1 AND source = 'weekly_review'
       ORDER BY effective_date DESC LIMIT 12`,
      [userId]
    ),
  ]);

  if (activeGoal?.end_date) {
    const goalEnd = toIsoDateString(activeGoal.end_date);
    const futureCap = addMonthsIso(today, TIMELINE_GOAL_DATE_CAP_MONTHS);
    if (goalEnd > today && goalEnd <= futureCap && goalEnd > rangeEnd) {
      rangeEnd = goalEnd;
    }
  }

  const rangeMonths = monthsSpanBetween(rangeStart, rangeEnd);

  const events: ProfileTimelineEvent[] = [];

  if (user?.onboarding_completed_at) {
    events.push({
      id: 'onboarding',
      date: toIsoDateString(user.onboarding_completed_at),
      type: 'onboarding',
      title: 'Profile started',
      summary: 'Onboarding completed. Targets and coaching activated.',
      metrics: [],
      tone: 'positive',
    });
  }

  for (const phase of phases) {
    const notes = phase.primary_goal_notes?.trim();
    events.push({
      id: `phase-${phase.id}`,
      date: toIsoDateString(phase.start_date),
      type: 'phase',
      title: `${formatPhase(phase.phase_type)} phase`,
      summary: notes
        ? notes.length > 120
          ? `${notes.slice(0, 117)}…`
          : notes
        : phase.target_weight_kg
          ? `Target weight ${Number(phase.target_weight_kg)} kg`
          : 'Training and nutrition phase set.',
      metrics: phase.target_weight_kg
        ? [{ label: 'Target', value: `${Number(phase.target_weight_kg)} kg` }]
        : [],
      tone: 'neutral',
    });
  }

  const weightsAsc = collapseWeightToDaily(weights, timezone).filter((w) => w.date >= rangeStart);
  const weightSeries: ProfileTimelineWeightPoint[] = weightsAsc.map((w) => ({
    date: w.date,
    kg: w.kg,
  }));

  let prevDayKg: number | null = null;
  for (const w of weightsAsc) {
    const delta = prevDayKg != null ? Math.round((w.kg - prevDayKg) * 10) / 10 : null;
    events.push({
      id: `weight-day-${w.date}`,
      date: w.date,
      type: 'weight',
      title: `${w.kg} kg`,
      summary:
        delta != null
          ? `${delta > 0 ? '+' : ''}${delta} kg vs prior log`
          : 'Weigh-in logged',
      metrics: [{ label: 'Weight', value: `${w.kg} kg` }],
      tone:
        delta != null && delta < -0.1
          ? 'positive'
          : delta != null && delta > 0.2
            ? 'warning'
            : 'neutral',
    });
    prevDayKg = w.kg;
  }

  for (const r of reviews) {
    const metrics = (r.metrics_json ?? {}) as Record<string, unknown>;
    const adj = (r.adjustments_json ?? {}) as Record<string, unknown>;
    const wins = Array.isArray(adj.wins) ? (adj.wins as string[]) : [];
    const leaks = Array.isArray(adj.leaks) ? (adj.leaks as string[]) : [];
    const proposed = typeof adj.proposedCalorieChange === 'number' ? adj.proposedCalorieChange : 0;

    const metricChips: Array<{ label: string; value: string }> = [];
    if (metrics.weightDeltaKg != null) {
      const d = Number(metrics.weightDeltaKg);
      metricChips.push({ label: 'Weight', value: `${d > 0 ? '+' : ''}${d} kg` });
    }
    if (metrics.proteinHitRate != null) {
      metricChips.push({ label: 'Protein', value: `${metrics.proteinHitRate}%` });
    }
    if (metrics.whoopRecoveryAvg != null) {
      metricChips.push({ label: 'Recovery', value: `${metrics.whoopRecoveryAvg}%` });
    }
    if (metrics.whoopStrainAvg != null) {
      metricChips.push({ label: 'Strain', value: String(metrics.whoopStrainAvg) });
    }

    let summary = r.summary_text?.trim() || 'Weekly review recorded.';
    if (wins[0] && !summary.includes(wins[0])) {
      summary = wins[0] + (leaks[0] ? ` · Fix: ${leaks[0]}` : '');
    }

    events.push({
      id: `review-${r.id}`,
      date: toIsoDateString(r.week_start_date),
      type: 'weekly_review',
      title: `Week of ${formatWeekLabel(r.week_start_date)}`,
      summary,
      metrics: metricChips,
      tone: proposed < 0 ? 'warning' : wins.length > leaks.length ? 'positive' : 'neutral',
    });

    if (proposed !== 0) {
      events.push({
        id: `target-${r.week_start_date}`,
        date: toIsoDateString(r.week_start_date),
        type: 'target_change',
        title: `Calorie plan ${proposed > 0 ? '+' : ''}${proposed} kcal`,
        summary: r.approved_at
          ? 'Approved and applied to your base target.'
          : typeof adj.adjustment === 'string'
            ? adj.adjustment
            : 'Suggested adjustment from weekly review.',
        metrics: [{ label: 'Change', value: `${proposed > 0 ? '+' : ''}${proposed} kcal` }],
        tone: 'neutral',
      });
    }
  }

  for (const t of targetChanges) {
    if (events.some((e) => e.id === `applied-${t.effective_date}`)) continue;
    events.push({
      id: `applied-${t.effective_date}`,
      date: toIsoDateString(t.effective_date),
      type: 'target_change',
      title: `Calories set to ${t.calories_kcal} kcal`,
      summary: t.reason ?? 'Weekly review adjustment applied.',
      metrics: [{ label: 'Target', value: `${t.calories_kcal} kcal` }],
      tone: 'neutral',
    });
  }

  events.sort((a, b) => b.date.localeCompare(a.date) || typeOrder(b.type) - typeOrder(a.type));

  const deduped: ProfileTimelineEvent[] = [];
  const seen = new Set<string>();
  for (const e of events) {
    const key = `${e.date}:${e.type}:${e.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(e);
  }

  const dedupedInRange = deduped.filter((e) => e.date.slice(0, 10) >= rangeStart);

  const currentWeightKg = await resolveLatestWeightKg(userId, today);
  const targetWeightKg = activeGoal?.target_weight_kg != null ? Number(activeGoal.target_weight_kg) : null;
  const phaseStart = activeGoal?.start_date ? toIsoDateString(activeGoal.start_date) : null;
  const startWeight = resolvePhaseStartWeight(weightsAsc, phaseStart);
  const weightTrendKg =
    currentWeightKg != null && startWeight != null
      ? Math.round((currentWeightKg - startWeight) * 10) / 10
      : null;
  const toTargetKg =
    currentWeightKg != null && targetWeightKg != null
      ? Math.round((currentWeightKg - targetWeightKg) * 10) / 10
      : null;
  const progressPct = goalProgressPct(currentWeightKg, targetWeightKg, startWeight);

  const latestWeeklyReview = dedupedInRange.find((e) => e.type === 'weekly_review') ?? null;
  const weeksTracked = dedupedInRange.filter((e) => e.type === 'weekly_review').length;

  const phaseBands = buildPhaseBands(phases, rangeStart, rangeEnd);
  if (phaseBands.length === 0 && activeGoal) {
    const start = phaseStart && phaseStart > rangeStart ? phaseStart : rangeStart;
    phaseBands.push({
      id: 'active',
      phaseType: activeGoal.phase_type,
      label: formatPhase(activeGoal.phase_type),
      startDate: start,
      endDate: rangeEnd,
      targetWeightKg: targetWeightKg,
      isActive: true,
    });
  }

  const targetHistory = phases
    .filter((p) => p.target_weight_kg != null)
    .map((p) => ({
      date: toIsoDateString(p.start_date),
      weightKg: Math.round(Number(p.target_weight_kg) * 10) / 10,
      phaseType: p.phase_type,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const targetDate =
    activeGoal?.end_date != null ? toIsoDateString(activeGoal.end_date) : null;
  const phaseType = activeGoal?.phase_type ?? null;

  const projection = estimateTargetProjection({
    daily: weightsAsc,
    currentKg: currentWeightKg,
    targetKg: targetWeightKg,
    todayIso: today,
    phaseType,
    targetDate,
  });
  const weightProjection = buildWeightProjection(
    today,
    rangeEnd,
    currentWeightKg,
    targetWeightKg,
    projection
  );

  return {
    events: dedupedInRange,
    weightSeries,
    weightProjection,
    targetWeightKg,
    currentWeightKg,
    phaseType,
    range: {
      start: rangeStart,
      end: rangeEnd,
      today,
      months: rangeMonths,
      pastMonths: TIMELINE_MONTHS_PAST,
      futureMonths: monthsAhead(today, rangeEnd),
    },
    phaseBands,
    target: {
      weightKg: targetWeightKg,
      setAt: phaseStart,
      lastUpdatedAt: activeGoal?.updated_at ? toIsoDateString(activeGoal.updated_at) : null,
      targetDate,
      projectedAt: projection.projectedAt,
      weeklyRateKg: projection.weeklyRateKg,
      paceSource: projection.paceSource,
      history: targetHistory,
    },
    summary: {
      weightTrendKg,
      toTargetKg,
      progressPct,
      weeksTracked,
      weightDays: weightsAsc.length,
    },
    latestWeeklyReview,
  };
}

function formatPhase(phase: string): string {
  return titleCaseWords(underscoreToSpace(phase));
}

function formatWeekLabel(dateStr: unknown): string {
  const d = new Date(`${toIsoDateString(dateStr)}T12:00:00`);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function typeOrder(type: ProfileTimelineEvent['type']): number {
  const order: Record<ProfileTimelineEvent['type'], number> = {
    weekly_review: 5,
    target_change: 4,
    weight: 3,
    phase: 2,
    onboarding: 1,
  };
  return order[type] ?? 0;
}

function buildPhaseBands(
  phases: Array<{
    id: string;
    phase_type: string;
    start_date: string;
    end_date: string | null;
    target_weight_kg: string | null;
    is_active: boolean;
  }>,
  rangeStart: string,
  rangeEnd: string
): ProfileTimelinePhaseBand[] {
  const sorted = [...phases].sort((a, b) =>
    toIsoDateString(a.start_date).localeCompare(toIsoDateString(b.start_date))
  );

  return sorted
    .map((p, i) => {
      const start = toIsoDateString(p.start_date);
      const next = sorted[i + 1];
      const naturalEnd = p.end_date
        ? toIsoDateString(p.end_date)
        : next
          ? addDaysIso(toIsoDateString(next.start_date), -1)
          : rangeEnd;
      const bandStart = start < rangeStart ? rangeStart : start;
      const bandEnd = naturalEnd > rangeEnd ? rangeEnd : naturalEnd;
      if (bandEnd < rangeStart || bandStart > rangeEnd) return null;

      return {
        id: p.id,
        phaseType: p.phase_type,
        label: formatPhase(p.phase_type),
        startDate: bandStart,
        endDate: bandEnd,
        targetWeightKg: p.target_weight_kg != null ? Number(p.target_weight_kg) : null,
        isActive: p.is_active && !p.end_date,
      };
    })
    .filter((b): b is ProfileTimelinePhaseBand => b != null);
}

function addMonthsIso(iso: string, months: number): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  d.setMonth(d.getMonth() + months);
  return toIsoDateString(d);
}

/** Inclusive calendar-month span for chart width (min 1). */
function monthsSpanBetween(startIso: string, endIso: string): number {
  const start = new Date(`${startIso.slice(0, 10)}T12:00:00`);
  const end = new Date(`${endIso.slice(0, 10)}T12:00:00`);
  const months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1;
  return Math.max(1, months);
}

function monthsAhead(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso.slice(0, 10)}T12:00:00`);
  const to = new Date(`${toIso.slice(0, 10)}T12:00:00`);
  return Math.max(0, (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()));
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  d.setDate(d.getDate() + days);
  return toIsoDateString(d);
}

export function collapseWeightToDaily(
  weights: Array<{ weight_kg: string; logged_at: string; source: string }>,
  timezone: string
): Array<{ date: string; kg: number }> {
  const byDay = new Map<string, { kg: number; loggedAtMs: number }>();
  for (const w of weights) {
    const loggedAtMs = new Date(w.logged_at).getTime();
    if (Number.isNaN(loggedAtMs)) continue;
    const day = localDateInTimezone(new Date(w.logged_at), timezone);
    const kg = Math.round(Number(w.weight_kg) * 10) / 10;
    const existing = byDay.get(day);
    if (!existing || loggedAtMs >= existing.loggedAtMs) {
      byDay.set(day, { kg, loggedAtMs });
    }
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, v]) => ({ date: day, kg: v.kg }));
}

function resolvePhaseStartWeight(
  daily: Array<{ date: string; kg: number }>,
  phaseStart: string | null
): number | null {
  if (daily.length === 0) return null;
  if (phaseStart) {
    const onOrAfter = daily.find((p) => p.date >= phaseStart.slice(0, 10));
    if (onOrAfter) return onOrAfter.kg;
  }
  return daily[0].kg;
}

function goalProgressPct(
  currentKg: number | null,
  targetKg: number | null,
  startKg: number | null
): number | null {
  if (currentKg == null || targetKg == null || startKg == null) return null;
  const need = Math.abs(startKg - targetKg);
  if (need < 0.2) return currentKg === targetKg ? 100 : null;

  if (targetKg < startKg) {
    const lost = startKg - currentKg;
    return Math.min(100, Math.max(0, (lost / (startKg - targetKg)) * 100));
  }
  if (targetKg > startKg) {
    const gained = currentKg - startKg;
    return Math.min(100, Math.max(0, (gained / (targetKg - startKg)) * 100));
  }
  return currentKg === targetKg ? 100 : 0;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

const MAX_WEEKLY_LOSS_KG = 1;
const MAX_WEEKLY_GAIN_KG = 0.5;
const DEFAULT_WEEKLY_LOSS_KG = 0.5;
const DEFAULT_WEEKLY_GAIN_KG = 0.25;
const MIN_TREND_DAYS = 14;

function estimateTargetProjection(input: {
  daily: Array<{ date: string; kg: number }>;
  currentKg: number | null;
  targetKg: number | null;
  todayIso: string;
  phaseType: string | null;
  targetDate: string | null;
}): {
  projectedAt: string | null;
  weeklyRateKg: number | null;
  paceSource: 'goal_date' | 'trend' | 'default' | null;
} {
  const { daily, currentKg, targetKg, todayIso, targetDate } = input;
  const empty = { projectedAt: null, weeklyRateKg: null, paceSource: null };

  if (currentKg == null || targetKg == null) return empty;

  const remaining = targetKg - currentKg;
  if (Math.abs(remaining) < 0.15) return empty;

  const direction = remaining < 0 ? 'lose' : 'gain';
  const kgRemaining = Math.abs(remaining);

  if (targetDate && targetDate > todayIso) {
    const days = daysBetween(todayIso, targetDate);
    const weeks = Math.max(days / 7, 1);
    let requiredWeekly = kgRemaining / weeks;
    if (direction === 'lose') {
      requiredWeekly = -clamp(requiredWeekly, 0.1, MAX_WEEKLY_LOSS_KG);
    } else {
      requiredWeekly = clamp(requiredWeekly, 0.1, MAX_WEEKLY_GAIN_KG);
    }
    requiredWeekly = Math.round(requiredWeekly * 100) / 100;
    return {
      projectedAt: targetDate,
      weeklyRateKg: requiredWeekly,
      paceSource: 'goal_date',
    };
  }

  const recentCutoff = addDaysIso(todayIso, -28);
  const recent = daily.filter((p) => p.date >= recentCutoff);
  let weeklyRateKg: number | null = null;

  if (recent.length >= 2) {
    const first = recent[0];
    const last = recent[recent.length - 1];
    const spanDays = daysBetween(first.date, last.date);
    if (spanDays >= MIN_TREND_DAYS) {
      const raw = Math.round(((last.kg - first.kg) / spanDays) * 7 * 100) / 100;
      if (direction === 'lose') {
        weeklyRateKg = clamp(raw, -MAX_WEEKLY_LOSS_KG, -0.05);
      } else {
        weeklyRateKg = clamp(raw, 0.05, MAX_WEEKLY_GAIN_KG);
      }
    }
  }

  const movingToward =
    weeklyRateKg != null &&
    ((remaining < 0 && weeklyRateKg < 0) || (remaining > 0 && weeklyRateKg > 0));

  if (movingToward && weeklyRateKg != null) {
    const weeksNeeded = kgRemaining / Math.abs(weeklyRateKg);
    if (weeksNeeded <= 104) {
      return {
        projectedAt: addDaysIso(todayIso, Math.round(weeksNeeded * 7)),
        weeklyRateKg,
        paceSource: 'trend',
      };
    }
  }

  weeklyRateKg = direction === 'lose' ? -DEFAULT_WEEKLY_LOSS_KG : DEFAULT_WEEKLY_GAIN_KG;
  const weeksNeeded = kgRemaining / Math.abs(weeklyRateKg);
  return {
    projectedAt: addDaysIso(todayIso, Math.round(weeksNeeded * 7)),
    weeklyRateKg,
    paceSource: 'default',
  };
}

function buildWeightProjection(
  todayIso: string,
  rangeEndIso: string,
  currentKg: number | null,
  targetKg: number | null,
  estimate: {
    projectedAt: string | null;
    weeklyRateKg: number | null;
    paceSource: 'goal_date' | 'trend' | 'default' | null;
  }
): ProfileTimelineWeightPoint[] {
  if (currentKg == null) return [];

  const points: ProfileTimelineWeightPoint[] = [{ date: todayIso, kg: currentKg }];
  if (targetKg == null) return points;

  let endIso = rangeEndIso;
  if (estimate.projectedAt && estimate.projectedAt < rangeEndIso) {
    endIso = estimate.projectedAt;
  }

  const totalDays = daysBetween(todayIso, endIso);
  if (totalDays <= 0 || Math.abs(targetKg - currentKg) < 0.15) return points;

  if (estimate.paceSource === 'goal_date' && estimate.projectedAt) {
    const stepDays = 7;
    for (let day = stepDays; day <= totalDays; day += stepDays) {
      const atEnd = day >= totalDays;
      const iso = atEnd ? endIso : addDaysIso(todayIso, day);
      const frac = atEnd ? 1 : day / totalDays;
      const kg = Math.round((currentKg + (targetKg - currentKg) * frac) * 10) / 10;
      points.push({ date: iso, kg: atEnd ? targetKg : kg });
      if (atEnd) break;
    }
    if (points[points.length - 1]?.date !== endIso) {
      points.push({ date: endIso, kg: targetKg });
    }
    return points;
  }

  if (estimate.weeklyRateKg != null && Math.abs(estimate.weeklyRateKg) >= 0.05) {
    let kg = currentKg;
    const d = new Date(`${todayIso.slice(0, 10)}T12:00:00`);
    const endMs = dateMs(endIso);
    while (true) {
      d.setDate(d.getDate() + 7);
      const iso = toIsoDateString(d);
      if (dateMs(iso) > endMs) break;
      kg = Math.round((kg + estimate.weeklyRateKg) * 10) / 10;
      if (targetKg < currentKg && kg <= targetKg) {
        points.push({ date: iso, kg: targetKg });
        return points;
      }
      if (targetKg > currentKg && kg >= targetKg) {
        points.push({ date: iso, kg: targetKg });
        return points;
      }
      points.push({ date: iso, kg });
    }
    return points;
  }

  points.push({ date: endIso, kg: targetKg });
  return points;
}

function dateMs(iso: string): number {
  return new Date(`${iso.slice(0, 10)}T12:00:00`).getTime();
}

function daysBetween(startIso: string, endIso: string): number {
  const start = new Date(`${startIso.slice(0, 10)}T12:00:00`);
  const end = new Date(`${endIso.slice(0, 10)}T12:00:00`);
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000));
}
