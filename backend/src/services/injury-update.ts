import { query, queryOne } from '../db/client';
import { invalidateTodayBriefCache } from './today-insights-llm';

const BODY_AREAS: Array<{ keys: string[]; area: string }> = [
  { keys: ['achilles', 'heel'], area: 'achilles' },
  { keys: ['shoulder', 'rotator'], area: 'shoulder' },
  { keys: ['wrist', 'forearm'], area: 'wrist' },
  { keys: ['knee', 'patella'], area: 'knee' },
  { keys: ['quad', 'quads'], area: 'quads' },
  { keys: ['hamstring', 'hamstrings'], area: 'hamstrings' },
  { keys: ['hip', 'hips'], area: 'hips' },
  { keys: ['back', 'spine', 'lower back'], area: 'lower_back' },
  { keys: ['ankle'], area: 'ankle' },
  { keys: ['elbow'], area: 'elbow' },
];

export interface InjuryUpdateParse {
  bodyArea: string;
  status: 'active' | 'monitor' | 'resolved';
  description: string;
}

export function injuryClarificationMessage(): string {
  return (
    'Which area is affected? Reply with e.g. **shoulder**, **knee**, **achilles**, **lower back**, **wrist**, or **hip** — ' +
    'and whether it is **active**, **monitor**, or **resolved**.'
  );
}

export function parseInjuryUpdate(text: string): InjuryUpdateParse | null {
  const lower = text.toLowerCase();
  let bodyArea: string | null = null;
  for (const entry of BODY_AREAS) {
    if (entry.keys.some((k) => lower.includes(k))) {
      bodyArea = entry.area;
      break;
    }
  }
  if (!bodyArea) return null;

  let status: InjuryUpdateParse['status'] = 'monitor';
  if (/\b(resolved|healed|fine now|back to normal|cleared)\b/.test(lower)) status = 'resolved';
  else if (/\b(active|acute|sharp|severe|bad|flared|flare)\b/.test(lower)) status = 'active';

  const description = text.trim().slice(0, 500);
  return { bodyArea, status, description };
}

export async function upsertInjuryFromChat(userId: string, update: InjuryUpdateParse): Promise<string> {
  const existing = await queryOne<{ id: string }>(
    `SELECT id FROM injuries_constraints
     WHERE user_id = $1 AND body_area = $2 AND deleted_at IS NULL
     LIMIT 1`,
    [userId, update.bodyArea]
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
      [userId, update.bodyArea, update.status, update.description]
    );
  }

  invalidateTodayBriefCache(userId);
  const label = update.bodyArea.replace(/_/g, ' ');
  return `Updated ${label} injury to **${update.status}**. Rules and today's plan will respect this on your next refresh.`;
}
