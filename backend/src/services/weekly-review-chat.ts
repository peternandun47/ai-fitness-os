import { approveWeeklyAdjustments } from './weekly-review';
import { withTransaction } from '../db/client';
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
      `Reply **approve adjustment ${review.metrics.weekStartDate} ${n.proposedCalorieChange > 0 ? '+' : ''}${n.proposedCalorieChange}** to apply ${n.proposedCalorieChange > 0 ? '+' : ''}${n.proposedCalorieChange} kcal to your daily target.`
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

export async function approveWeeklyReviewFromChat(userId: string, userQuery: string) {
  const match = /^approve adjustment (\d{4}-\d{2}-\d{2}) ([+-]?\d+)$/i.exec(userQuery.trim());
  if (!match) throw new Error('Copy the approval command from the weekly review so I can verify its week and calorie change.');

  const weekStartDate = match[1];
  const calorieChange = Number(match[2]);
  return withTransaction(async () => {
    const { newCalories, applied } = await approveWeeklyAdjustments(userId, weekStartDate, calorieChange);
    if (applied) {
      await logStructuredDecision(userId, {
        requestType: 'weekly_review_approve',
        userQuery,
        headline: `Approved ${calorieChange > 0 ? '+' : ''}${calorieChange} kcal`,
        summary: `Weekly adjustment applied. New base calories: ${newCalories} kcal.`,
      });
    }
    return {
      message: `**Approved.** Base calories updated to **${newCalories} kcal** for the review of ${weekStartDate}.`,
      newCalories,
      weekStartDate,
    };
  });
}
