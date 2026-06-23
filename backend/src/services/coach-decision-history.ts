import { query } from '../db/client';

export interface RecentDecisionRow {
  logDate: string;
  requestType: string;
  userQuery: string;
  decision: string | null;
  headline: string | null;
}

export async function getRecentDecisions(userId: string, limit = 5): Promise<RecentDecisionRow[]> {
  const rows = await query<{
    log_date: string;
    request_type: string;
    user_query: string;
    recommendation_json: { headline?: string } | null;
    rules_fired: string[] | null;
  }>(
    `SELECT dl.log_date, dr.request_type, dr.user_query, dr.recommendation_json, dr.rules_fired
     FROM decisions_recommendations dr
     LEFT JOIN daily_logs dl ON dl.id = dr.daily_log_id
     WHERE dr.user_id = $1
     ORDER BY dr.created_at DESC
     LIMIT $2`,
    [userId, limit]
  );

  return rows.map((r) => ({
    logDate: r.log_date ?? 'unknown',
    requestType: r.request_type,
    userQuery: r.user_query?.slice(0, 120) ?? '',
    decision: r.rules_fired?.[0] ?? null,
    headline: r.recommendation_json?.headline ?? null,
  }));
}

export function formatRecentDecisionsForLlm(rows: RecentDecisionRow[]): string | null {
  if (!rows.length) return null;
  return rows
    .map((r) => {
      const bits = [`${r.logDate}: ${r.requestType}`];
      if (r.headline) bits.push(`"${r.headline}"`);
      if (r.userQuery) bits.push(`(asked: ${r.userQuery})`);
      return `- ${bits.join(' · ')}`;
    })
    .join('\n');
}

export async function logStructuredDecision(
  userId: string,
  input: {
    requestType: string;
    userQuery: string;
    headline: string;
    summary: string;
    dailyLogId?: string | null;
  }
): Promise<string | undefined> {
  const rows = await query<{ id: string }>(
    `INSERT INTO decisions_recommendations
      (user_id, daily_log_id, request_type, user_query, context_snapshot_json, rules_fired,
       recommendation_json, reasoning_summary, confidence, model_version)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      userId,
      input.dailyLogId ?? null,
      input.requestType,
      input.userQuery,
      JSON.stringify({ type: input.requestType }),
      [],
      JSON.stringify({ headline: input.headline, summary: input.summary }),
      input.summary,
      0.95,
      'structured',
    ]
  );
  return rows[0]?.id;
}
