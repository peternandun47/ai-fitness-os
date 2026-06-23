import { query, queryOne } from '../db/client';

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

export interface ProfileTimelineResponse {
  events: ProfileTimelineEvent[];
  weightSeries: ProfileTimelineWeightPoint[];
  targetWeightKg: number | null;
  currentWeightKg: number | null;
  phaseType: string | null;
}

export async function buildProfileTimeline(userId: string, weekLimit = 16): Promise<ProfileTimelineResponse> {
  const [user, activeGoal, phases, weights, reviews, targetChanges] = await Promise.all([
    queryOne<{ onboarding_completed_at: string | null }>(
      'SELECT onboarding_completed_at FROM users WHERE id = $1',
      [userId]
    ),
    queryOne<{ phase_type: string; target_weight_kg: string | null }>(
      'SELECT phase_type, target_weight_kg FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1',
      [userId]
    ),
    query<{ id: string; phase_type: string; start_date: string; target_weight_kg: string | null; primary_goal_notes: string | null }>(
      `SELECT id, phase_type, start_date, target_weight_kg, primary_goal_notes
       FROM goals_phases WHERE user_id = $1 ORDER BY start_date DESC LIMIT 8`,
      [userId]
    ),
    query<{ weight_kg: string; logged_at: string; source: string }>(
      `SELECT weight_kg, logged_at, source FROM bodyweight_logs
       WHERE user_id = $1 ORDER BY logged_at DESC LIMIT 40`,
      [userId]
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

  const events: ProfileTimelineEvent[] = [];

  if (user?.onboarding_completed_at) {
    events.push({
      id: 'onboarding',
      date: user.onboarding_completed_at.split('T')[0],
      type: 'onboarding',
      title: 'Profile started',
      summary: 'Onboarding completed — targets and coaching activated.',
      metrics: [],
      tone: 'positive',
    });
  }

  for (const phase of phases) {
    const notes = phase.primary_goal_notes?.trim();
    events.push({
      id: `phase-${phase.id}`,
      date: String(phase.start_date).slice(0, 10),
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

  const weightsAsc = [...weights].reverse();
  const weightSeries: ProfileTimelineWeightPoint[] = weightsAsc.map((w) => ({
    date: w.logged_at.split('T')[0],
    kg: Math.round(Number(w.weight_kg) * 10) / 10,
  }));

  for (let i = 0; i < weightsAsc.length; i++) {
    const w = weightsAsc[i];
    const kg = Math.round(Number(w.weight_kg) * 10) / 10;
    const prev = i > 0 ? Number(weightsAsc[i - 1].weight_kg) : null;
    const delta = prev != null ? Math.round((kg - prev) * 10) / 10 : null;

    events.push({
      id: `weight-${w.logged_at}`,
      date: w.logged_at.split('T')[0],
      type: 'weight',
      title: `Weight ${kg} kg`,
      summary:
        delta != null
          ? `${delta > 0 ? '+' : ''}${delta} kg from prior log (${w.source})`
          : `Logged via ${w.source}`,
      metrics: delta != null ? [{ label: 'Δ', value: `${delta > 0 ? '+' : ''}${delta} kg` }] : [],
      tone: delta != null && Math.abs(delta) > 0.4 ? 'warning' : 'neutral',
    });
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
      date: String(r.week_start_date).slice(0, 10),
      type: 'weekly_review',
      title: `Week of ${formatWeekLabel(r.week_start_date)}`,
      summary,
      metrics: metricChips,
      tone: proposed < 0 ? 'warning' : wins.length > leaks.length ? 'positive' : 'neutral',
    });

    if (proposed !== 0) {
      events.push({
        id: `target-${r.week_start_date}`,
        date: String(r.week_start_date).slice(0, 10),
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
      date: String(t.effective_date).slice(0, 10),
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

  return {
    events: deduped.slice(0, 24),
    weightSeries,
    targetWeightKg: activeGoal?.target_weight_kg != null ? Number(activeGoal.target_weight_kg) : null,
    currentWeightKg: weights[0] ? Number(weights[0].weight_kg) : null,
    phaseType: activeGoal?.phase_type ?? null,
  };
}

function formatPhase(phase: string): string {
  return phase.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatWeekLabel(dateStr: string): string {
  const d = new Date(`${String(dateStr).slice(0, 10)}T12:00:00`);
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
