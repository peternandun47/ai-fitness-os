import { parseInjuryUpdatePayload, type InjuryUpdatePayload } from '@ai-fitness-os/shared';
import { underscoreToSpace } from '@ai-fitness-os/shared';
import { query, queryOne } from '../db/client';
import { invalidateTodayBriefCache } from './today-insights-llm';

export type InjuryUpdateParse = InjuryUpdatePayload;

export function injuryClarificationMessage(): string {
  return (
    'Which area is affected? Reply with e.g. **shoulder**, **knee**, **achilles**, **lower back**, **wrist**, or **hip** — ' +
    'and whether it is **active**, **monitor**, or **resolved**.'
  );
}

/** Shape validation for chat-agent `injury_update`. */
export function parseInjuryUpdateStructured(raw: unknown): InjuryUpdateParse | null {
  return parseInjuryUpdatePayload(raw);
}

export async function upsertInjuryFromChat(userId: string, update: InjuryUpdateParse): Promise<string> {
  const existing = await queryOne<{ id: string }>(
    `SELECT id FROM injuries_constraints
     WHERE user_id = $1 AND body_area = $2 AND deleted_at IS NULL
     LIMIT 1`,
    [userId, update.body_area]
  );

  if (existing) {
    await query(
      `UPDATE injuries_constraints
       SET status = $1, description = $2, updated_at = NOW()
       WHERE id = $3`,
      [update.status, update.description, existing.id]
    );
  } else {
    await query(
      `INSERT INTO injuries_constraints (user_id, body_area, status, description, restricted_movements, restricted_activities)
       VALUES ($1, $2, $3, $4, '{}', '{}')`,
      [userId, update.body_area, update.status, update.description]
    );
  }

  invalidateTodayBriefCache(userId);
  const label = underscoreToSpace(update.body_area);
  return `Updated ${label} injury to **${update.status}**. Rules and today's plan will respect this on your next refresh.`;
}
