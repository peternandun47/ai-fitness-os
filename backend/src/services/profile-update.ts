import { query, queryOne, withTransaction } from '../db/client';
import { logBodyweight, resolveLatestWeightEntry, resolveLatestWeightKg } from './ledger';
import { resolveAthleteLocalDate } from '../utils/athlete-date';
import { parseCalendarDate } from '../utils/dates';
import { invalidateTodayBriefCache } from './today-insights-llm';

export interface ProfileUpdateInput {
  name?: string;
  sex?: 'male' | 'female' | 'other';
  birthDate?: string;
  heightCm?: number;
  weightKg?: number;
  phaseType?: string;
  targetWeightKg?: number;
  targetDate?: string | null;
  primaryGoalNotes?: string;
  strengthGoalNotes?: string;
  baseCalories?: number;
  baseProtein?: number;
  legDayBump?: number;
  sports?: string[];
}

export interface ProfileSnapshot {
  user: {
    name: string | null;
    sex: string | null;
    birthDate: string | null;
    heightCm: number | null;
    onboardingCompletedAt: string | null;
  };
  body: {
    weightKg: number | null;
    weightLoggedAt: string | null;
  };
  targets: {
    baseCalories: number | null;
    baseProtein: number | null;
    legDayBump: number | null;
    sports: string[];
  };
  goals: {
    phaseType: string | null;
    targetWeightKg: number | null;
    targetDate: string | null;
    primaryGoalNotes: string | null;
    strengthGoalNotes: string | null;
  };
  injuries: Array<{ bodyArea: string; status: string; description: string }>;
}

export async function loadProfileSnapshot(userId: string): Promise<ProfileSnapshot> {
  const today = await resolveAthleteLocalDate(userId);
  const [user, profile, goal, weightEntry, injuries] = await Promise.all([
    queryOne<{
      name: string | null;
      sex: string | null;
      birth_date: string | null;
      height_cm: string | null;
      onboarding_completed_at: string | null;
    }>('SELECT name, sex, birth_date::text AS birth_date, height_cm, onboarding_completed_at::date::text AS onboarding_completed_at FROM users WHERE id = $1', [userId]),
    queryOne<{
      base_calories_kcal: number | null;
      base_protein_g: number | null;
      leg_day_calorie_bump: number | null;
      sports: string[] | null;
    }>(
      'SELECT base_calories_kcal, base_protein_g, leg_day_calorie_bump, sports FROM user_profile_constraints WHERE user_id = $1',
      [userId]
    ),
    queryOne<{
      phase_type: string;
      target_weight_kg: string | null;
      primary_goal_notes: string | null;
      strength_goal_notes: string | null;
      end_date: string | null;
    }>(
      'SELECT phase_type, target_weight_kg, primary_goal_notes, strength_goal_notes, end_date::text AS end_date FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1',
      [userId]
    ),
    resolveLatestWeightEntry(userId, today),
    query<{ body_area: string; status: string; description: string }>(
      'SELECT body_area, status, description FROM injuries_constraints WHERE user_id = $1 AND deleted_at IS NULL',
      [userId]
    ),
  ]);

  return {
    user: {
      name: user?.name ?? null,
      sex: user?.sex ?? null,
      birthDate: user?.birth_date != null ? parseCalendarDate(user.birth_date) : null,
      heightCm: user?.height_cm != null ? Number(user.height_cm) : null,
      onboardingCompletedAt:
        user?.onboarding_completed_at != null ? parseCalendarDate(user.onboarding_completed_at) : null,
    },
    body: {
      weightKg: weightEntry?.weightKg ?? null,
      weightLoggedAt: weightEntry?.loggedAt ?? null,
    },
    targets: {
      baseCalories: profile?.base_calories_kcal ?? null,
      baseProtein: profile?.base_protein_g ?? null,
      legDayBump: profile?.leg_day_calorie_bump ?? null,
      sports: profile?.sports ?? [],
    },
    goals: {
      phaseType: goal?.phase_type ?? null,
      targetWeightKg: goal?.target_weight_kg != null ? Number(goal.target_weight_kg) : null,
      targetDate: goal?.end_date != null ? parseCalendarDate(goal.end_date) : null,
      primaryGoalNotes: goal?.primary_goal_notes ?? null,
      strengthGoalNotes: goal?.strength_goal_notes ?? null,
    },
    injuries: injuries.map((i) => ({
      bodyArea: i.body_area,
      status: i.status,
      description: i.description,
    })),
  };
}

export function formatProfileForLlm(snapshot: ProfileSnapshot): string {
  const lines = [
    '## Current profile (user may edit fields on this page)',
    `Name: ${snapshot.user.name ?? 'not set'}`,
    `Sex: ${snapshot.user.sex ?? 'not set'}`,
    `Birth date: ${snapshot.user.birthDate ?? 'not set'}`,
    `Height: ${snapshot.user.heightCm != null ? `${snapshot.user.heightCm} cm` : 'not set'}`,
    `Weight: ${snapshot.body.weightKg != null ? `${snapshot.body.weightKg} kg` : 'not set'}`,
    `Phase: ${snapshot.goals.phaseType ?? 'not set'}`,
    `Target weight: ${snapshot.goals.targetWeightKg != null ? `${snapshot.goals.targetWeightKg} kg` : 'not set'}`,
    `Target date: ${snapshot.goals.targetDate ?? 'not set'}`,
    `Calorie target: ${snapshot.targets.baseCalories ?? 'not set'} kcal`,
    `Protein target: ${snapshot.targets.baseProtein ?? 'not set'} g`,
    `Leg day calorie bump: ${snapshot.targets.legDayBump ?? 'not set'} kcal`,
    `Sports / activities: ${snapshot.targets.sports.length ? snapshot.targets.sports.join(', ') : 'none'}`,
    `Body goal notes: ${snapshot.goals.primaryGoalNotes ?? 'none'}`,
    `Strength goals: ${snapshot.goals.strengthGoalNotes ?? 'none'}`,
  ];

  if (snapshot.injuries.length) {
    lines.push('', '## Injuries');
    for (const i of snapshot.injuries) {
      lines.push(`- ${i.bodyArea} (${i.status}): ${i.description}`);
    }
  }

  lines.push(
    '',
    'Help the user clarify goals, calorie plan, and strength targets. Use memory_updates for durable preferences and goal_notes for phase context. Suggest they save the form when numbers should change.'
  );

  return lines.join('\n');
}

export async function updateUserProfile(userId: string, input: ProfileUpdateInput) {
  const snapshot = await withTransaction(async () => {
    await query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId]);
    await persistProfileUpdate(userId, input);
    return loadProfileSnapshot(userId);
  });
  invalidateTodayBriefCache(userId);
  return snapshot;
}

async function persistProfileUpdate(userId: string, input: ProfileUpdateInput) {
  if (input.name != null || input.sex != null || input.birthDate != null || input.heightCm != null) {
    await query(
      `UPDATE users SET
        name = COALESCE($1, name),
        sex = COALESCE($2, sex),
        birth_date = COALESCE($3, birth_date),
        height_cm = COALESCE($4, height_cm),
        updated_at = NOW()
       WHERE id = $5`,
      [input.name ?? null, input.sex ?? null, input.birthDate ?? null, input.heightCm ?? null, userId]
    );
  }

  if (
    input.baseCalories != null ||
    input.baseProtein != null ||
    input.legDayBump != null ||
    input.sports != null
  ) {
    await query(
      `UPDATE user_profile_constraints SET
        base_calories_kcal = COALESCE($1, base_calories_kcal),
        base_protein_g = COALESCE($2, base_protein_g),
        leg_day_calorie_bump = COALESCE($3, leg_day_calorie_bump),
        sports = COALESCE($4, sports),
        updated_at = NOW()
       WHERE user_id = $5`,
      [input.baseCalories ?? null, input.baseProtein ?? null, input.legDayBump ?? null, input.sports ?? null, userId]
    );
  }

  if (
    input.phaseType != null ||
    input.targetWeightKg != null ||
    input.targetDate !== undefined ||
    input.primaryGoalNotes != null ||
    input.strengthGoalNotes != null
  ) {
    const existing = await queryOne<{
      id: string;
      phase_type: string;
      target_weight_kg: string | null;
      target_date: string | null;
      primary_goal_notes: string | null;
      strength_goal_notes: string | null;
    }>(
      `SELECT id, phase_type, target_weight_kg, end_date::text AS target_date, primary_goal_notes, strength_goal_notes
       FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1`,
      [userId]
    );

    const phaseChanging =
      input.phaseType != null && existing != null && existing.phase_type !== input.phaseType;

    if (phaseChanging && existing) {
      await query(
        `UPDATE goals_phases SET is_active = false, end_date = CURRENT_DATE, updated_at = NOW() WHERE id = $1`,
        [existing.id]
      );
      await query(
        `INSERT INTO goals_phases (user_id, phase_type, target_weight_kg, end_date, primary_goal_notes, strength_goal_notes, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, true)`,
        [
          userId,
          input.phaseType,
          input.targetWeightKg ?? existing.target_weight_kg,
          input.targetDate === undefined ? existing.target_date : input.targetDate,
          input.primaryGoalNotes ?? existing.primary_goal_notes,
          input.strengthGoalNotes ?? existing.strength_goal_notes,
        ]
      );
    } else if (existing) {
      await query(
        `UPDATE goals_phases SET
          phase_type = COALESCE($1, phase_type),
          target_weight_kg = COALESCE($2, target_weight_kg),
          end_date = CASE WHEN $6 THEN $3 ELSE end_date END,
          primary_goal_notes = COALESCE($4, primary_goal_notes),
          strength_goal_notes = COALESCE($5, strength_goal_notes),
          updated_at = NOW()
         WHERE id = $7`,
        [
          input.phaseType ?? null,
          input.targetWeightKg ?? null,
          input.targetDate ?? null,
          input.primaryGoalNotes ?? null,
          input.strengthGoalNotes ?? null,
          input.targetDate !== undefined,
          existing.id,
        ]
      );
    } else if (input.phaseType) {
      await query(
        `INSERT INTO goals_phases (user_id, phase_type, target_weight_kg, end_date, primary_goal_notes, strength_goal_notes, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, true)`,
        [
          userId,
          input.phaseType,
          input.targetWeightKg ?? null,
          input.targetDate ?? null,
          input.primaryGoalNotes ?? null,
          input.strengthGoalNotes ?? null,
        ]
      );
    }
  }

  if (input.weightKg != null && Number.isFinite(input.weightKg) && input.weightKg > 0) {
    const today = await resolveAthleteLocalDate(userId);
    const currentKg = await resolveLatestWeightKg(userId, today);
    const weightChanged = currentKg == null || Math.abs(currentKg - input.weightKg) > 0.05;
    if (weightChanged) {
      await logBodyweight(userId, input.weightKg, true);
    }
  }

}
