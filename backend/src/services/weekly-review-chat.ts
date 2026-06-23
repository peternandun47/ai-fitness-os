import { queryOne } from '../db/client';
import { approveWeeklyAdjustments } from './weekly-review';
import { logStructuredDecision } from './coach-decision-history';

export interface WeeklyReviewChatResult {
  id?: string;
  metrics: { weekStartDate: string };
  narrative: {
    summary: string;
    wins: string[];
    leaks: string[];
    adjustment: string;
    proposedCalorieChange: number;
  };
}

export function formatWeeklyReviewChatResponse(review: WeeklyReviewChatResult): string {
  const n = review.narrative;
  const lines = [
    `**Weekly review** (week of ${review.metrics.weekStartDate})`,
    '',
    n.summary,
  ];
  if (n.wins.length) lines.push('', '**Wins**', ...n.wins.map((w) => `• ${w}`));
  if (n.leaks.length) lines.push('', '**Leaks**', ...n.leaks.map((l) => `• ${l}`));
  if (n.adjustment) lines.push('', `**Adjustment:** ${n.adjustment}`);
  if (n.proposedCalorieChange !== 0) {
    lines.push(
      '',
      `Reply **"approve adjustment"** to apply ${n.proposedCalorieChange > 0 ? '+' : ''}${n.proposedCalorieChange} kcal to your daily target.`
    );
  }
  return lines.join('\n');
}

export function weeklyReviewChatActions(review: WeeklyReviewChatResult): Array<{
  type: string;
  label: string;
  weekStartDate: string;
  calorieChange: number;
}> {
  if (review.narrative.proposedCalorieChange === 0) return [];
  return [
    {
      type: 'approve_weekly',
      label: `Apply ${review.narrative.proposedCalorieChange > 0 ? '+' : ''}${review.narrative.proposedCalorieChange} kcal`,
      weekStartDate: review.metrics.weekStartDate,
      calorieChange: review.narrative.proposedCalorieChange,
    },
  ];
}

export async function getPendingWeeklyReview(userId: string) {
  return queryOne<{
    id: string;
    week_start_date: string;
    adjustments_json: {
      proposedCalorieChange?: number;
    } | null;
    approved_at: string | null;
  }>(
    `SELECT id, week_start_date, adjustments_json, approved_at
     FROM weekly_reviews
     WHERE user_id = $1 AND approved_at IS NULL
     ORDER BY week_start_date DESC
     LIMIT 1`,
    [userId]
  );
}

export async function approveWeeklyReviewFromChat(
  userId: string,
  userQuery: string
): Promise<{ message: string; newCalories: number; weekStartDate: string }> {
  const pending = await getPendingWeeklyReview(userId);
  if (!pending) {
    throw new Error('No pending weekly review to approve. Ask for a weekly review first.');
  }

  const calorieChange = pending.adjustments_json?.proposedCalorieChange ?? 0;
  if (calorieChange === 0) {
    throw new Error('Latest weekly review has no calorie adjustment to apply.');
  }

  const { newCalories } = await approveWeeklyAdjustments(userId, pending.week_start_date, calorieChange);

  await logStructuredDecision(userId, {
    requestType: 'weekly_review_approve',
    userQuery,
    headline: `Approved ${calorieChange > 0 ? '+' : ''}${calorieChange} kcal`,
    summary: `Weekly adjustment applied. New base calories: ${newCalories} kcal.`,
  });

  return {
    message: `**Approved.** Base calories updated to **${newCalories} kcal** (${calorieChange > 0 ? '+' : ''}${calorieChange} from weekly review). Today's targets will reflect this.`,
    newCalories,
    weekStartDate: pending.week_start_date,
  };
}
