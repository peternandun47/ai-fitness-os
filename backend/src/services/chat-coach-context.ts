import { buildAthleteContext, formatAthleteContextForChat } from './athlete-context';
import { invalidateAthleteContextCache } from './athlete-context-cache';
import { getCoachChatContextConfig, buildCoachChatContextForLlm } from './coach-chat-context';
import { formatMemoryForLlm, loadCoachMemory } from './coach-memory';
import { formatRecentDecisionsForLlm, getRecentDecisions } from './coach-decision-history';
import {
  fetchChatContextExtras,
  normalizeContextSlices,
  type ContextSlice,
} from './chat-context-retrieval';
import type { ChatPlan, ChatTriageResult } from './chat-llm';
import { pickExerciseQueryForChat } from './exercise-history';
import { getTodayState } from './ledger';
import { fetchTrainingDayChatBlock, findIsoDateInText } from './training-day-chat';
import { queryOne } from '../db/client';
import { getChatHistory } from './ui-context';
import type { ParsedWorkoutSession } from './workout-parser';

export const MAX_CONTEXT_SLICES = 5;

export interface ChatContextLoadOpts {
  requestType?: string;
  profileCoach?: boolean;
}

const RUNNING_HINTS = ['run', 'running', 'pace', 'marathon', 'strava', 'mile', 'km', 'cardio', 'jog'];
const NUTRITION_HINTS = [
  'calorie',
  'calories',
  'kcal',
  'protein',
  'macro',
  'meal',
  'food',
  'eat',
  'lunch',
  'dinner',
  'breakfast',
  'snack',
  'fat',
  'carbs',
  'nutrition',
  'diet',
];
const TRAINING_HINTS = [
  'workout',
  'train',
  'lifting',
  'lift',
  'squat',
  'bench',
  'deadlift',
  'press',
  'row',
  'pull',
  'leg day',
  'volume',
  'rpe',
  'session',
  'gym',
];

function messageIncludesAny(message: string, hints: string[]): boolean {
  const lower = message.toLowerCase();
  return hints.some((h) => lower.includes(h));
}

export async function loadChatContext(
  userId: string,
  date: string,
  message: string,
  opts?: ChatContextLoadOpts
) {
  const [state, goal, coachMemory, chatHistory, recentDecisions] = await Promise.all([
    getTodayState(userId, date),
    queryOne<{ phase_type: string; primary_goal_notes: string }>(
      'SELECT phase_type, primary_goal_notes FROM goals_phases WHERE user_id = $1 AND is_active = true LIMIT 1',
      [userId]
    ),
    loadCoachMemory(userId),
    getChatHistory(userId, getCoachChatContextConfig().fetchLimit, { excludeProfile: true }),
    getRecentDecisions(userId),
  ]);

  const athleteCtx = await buildAthleteContext(userId, date, {
    userQuery: message,
    requestType: opts?.requestType ?? 'chat',
    memoryContext: formatMemoryForLlm(coachMemory),
    recentChat: buildCoachChatContextForLlm(chatHistory),
    recentDecisions: formatRecentDecisionsForLlm(recentDecisions) ?? undefined,
    foodConfidenceToday: state.meals.length
      ? state.meals.reduce((s, m) => s + Number(m.confidence || 0.7), 0) / state.meals.length
      : 0.8,
    sorenessConfidence: Object.keys(state.soreness).length > 0 ? 0.95 : 0.6,
    profile: {
      phase: (goal?.phase_type as 'recomp') ?? 'recomp',
      goalNotes: goal?.primary_goal_notes ?? 'Body recomposition',
      constraintLabels: state.injuries.map((i) => `${i.body_area}_${i.status}`),
    },
    preloadedState: state,
  });

  return { athleteCtx, chatHistory, memoryContext: formatMemoryForLlm(coachMemory) };
}

export function inferAutoContextSlices(message: string, plan: ChatPlan): ContextSlice[] {
  if (plan === 'actions') return [];

  const slices: ContextSlice[] = [];
  const lower = message.toLowerCase();

  if (messageIncludesAny(message, RUNNING_HINTS)) slices.push('running');
  if (messageIncludesAny(message, NUTRITION_HINTS)) slices.push('nutrition_week');
  if (messageIncludesAny(message, TRAINING_HINTS)) {
    slices.push('training_history', 'lift_progression');
  }

  if (pickExerciseQueryForChat({ userMessage: message })) {
    slices.push('exercise_history');
  }

  if (
    lower.includes('last friday') ||
    lower.includes('yesterday') ||
    lower.includes('what did i do') ||
    lower.includes('my workout on') ||
    findIsoDateInText(message)
  ) {
    slices.push('training_day');
  }

  return slices;
}

export function inferPostActionSlices(
  metadata: Record<string, unknown>,
  anchorDate: string
): ContextSlice[] {
  const slices: ContextSlice[] = [];
  const actions = Array.isArray(metadata.actions) ? (metadata.actions as string[]) : [];

  if (actions.includes('log_workout')) {
    slices.push('training_day', 'lift_progression');
    metadata._postActionTrainingDate = anchorDate;
  }
  if (actions.includes('log_meal') || actions.includes('macro_day_total') || actions.includes('update_day_fiber')) {
    slices.push('nutrition_week');
  }
  if (actions.includes('log_soreness') && !slices.includes('training_history')) {
    slices.push('training_history');
  }

  return slices;
}

export function mergeContextSlices(...groups: ContextSlice[][]): ContextSlice[] {
  return normalizeContextSlices(groups.flat()).slice(0, MAX_CONTEXT_SLICES);
}

export function formatParsedWorkoutSessionForCoach(session: ParsedWorkoutSession): string {
  const lines = [
    `Workout type: ${session.workoutType}`,
    `Total volume: ${Math.round(session.totalVolumeKg)} kg · Fatigue: ${session.fatigueScore}/10`,
    session.rpeSessionAvg != null ? `Session avg RPE: ${session.rpeSessionAvg}` : null,
    '',
    'Exercises (exact sets saved this turn):',
  ].filter((l): l is string => l != null);

  for (const ex of session.exercises) {
    const id = ex.canonicalId ? ` [${ex.canonicalId}]` : '';
    lines.push(`  ${ex.name}${id}:`);
    if (!ex.sets.length) {
      lines.push('    (no sets)');
      continue;
    }
    ex.sets.forEach((set, i) => {
      const tags: string[] = [];
      if (set.isWarmup) tags.push('warmup');
      if (set.isFailure) tags.push('failure');
      if (set.isDropSet) tags.push('drop set');
      const tagSuffix = tags.length ? ` (${tags.join(', ')})` : '';
      const load = set.loadKg != null ? `${set.loadKg} kg` : 'bodyweight';
      const reps = set.reps != null ? ` × ${set.reps}` : '';
      const rpe = set.rpe != null ? ` @ RPE ${set.rpe}` : '';
      lines.push(`    set ${i + 1}: ${load}${reps}${rpe}${tagSuffix}`);
    });
  }

  return lines.join('\n');
}

export function formatTurnActionsBlock(
  metadata: Record<string, unknown>,
  activityNotes: string[]
): string {
  const actions = Array.isArray(metadata.actions) ? (metadata.actions as string[]) : [];
  if (!actions.length && !activityNotes.length) return '';

  const lines = [
    '## This turn — diary updates (just saved; use for coaching)',
    `Actions completed: ${actions.length ? actions.join(', ') : 'none'}`,
  ];

  const session = metadata.loggedWorkoutSession as ParsedWorkoutSession | undefined;
  if (session?.exercises?.length) {
    lines.push('', formatParsedWorkoutSessionForCoach(session));
  }

  const totals = metadata.totals as Record<string, unknown> | undefined;
  if (totals && typeof totals.caloriesBest === 'number') {
    const fiber = totals.fiberBest != null ? ` · ~${totals.fiberBest}g fiber` : '';
    lines.push(
      '',
      `Meal/day macros saved: ~${Math.round(totals.caloriesBest)} kcal · ~${Math.round((totals.proteinBest as number) ?? 0)}g protein${fiber}`
    );
  }

  if (metadata.fiberBest != null) {
    lines.push('', `Fiber saved this turn: ${metadata.fiberBest}g`);
  }

  if (metadata.manualBurnKcal != null) {
    lines.push('', `Manual activity burn saved: ~${metadata.manualBurnKcal} kcal`);
  }

  if (metadata.workoutClarification) {
    lines.push('', 'Workout needs clarification before save — coach the athlete on which variant to log.');
  }

  if (activityNotes.length) {
    lines.push('', 'System notes:', ...activityNotes.map((n) => `- ${n}`));
  }

  lines.push(
    '',
    'The athlete snapshot and retrieved sections below are refreshed after these saves — cite them for "where am I now?" and progression.'
  );

  return lines.join('\n');
}

export interface EnrichCoachContextOpts {
  triage?: ChatTriageResult;
  metadata?: Record<string, unknown>;
  activityNotes?: string[];
  afterActions?: boolean;
  contextPrefix?: string;
  profileCoach?: boolean;
  requestType?: string;
}

/** Build or refresh the full coach context block (snapshot + slices + optional turn delta). */
export async function enrichCoachContextBlock(
  userId: string,
  date: string,
  message: string,
  enrichOpts: EnrichCoachContextOpts = {}
): Promise<{ contextBlock: string; slicesApplied: ContextSlice[] }> {
  const {
    triage,
    metadata = {},
    activityNotes = [],
    afterActions = false,
    contextPrefix,
    profileCoach = false,
    requestType,
  } = enrichOpts;

  if (afterActions) {
    invalidateAthleteContextCache(userId, date);
  }

  const { athleteCtx, chatHistory } = await loadChatContext(userId, date, message, {
    profileCoach,
    requestType,
  });

  let contextBlock = formatAthleteContextForChat(athleteCtx, {
    skipUserQuestion: true,
    skipRecentChat: Boolean(chatHistory.length),
  });

  if (contextPrefix) {
    contextBlock = `${contextPrefix}\n\n${contextBlock}`;
  }

  let slicesApplied: ContextSlice[] = [];
  if (!profileCoach) {
    const plan = triage?.plan ?? 'coach';
    const merged = mergeContextSlices(
      triage?.contextSlices ?? [],
      inferAutoContextSlices(message, plan),
      afterActions ? inferPostActionSlices(metadata, date) : []
    );

    const trainingDate =
      (metadata._postActionTrainingDate as string | undefined) ??
      triage?.trainingDate ??
      (merged.includes('training_day') && afterActions ? date : null);

    if (merged.length) {
      const extras = await fetchChatContextExtras(userId, date, merged, {
        exerciseQuery: triage?.exerciseQuery,
        trainingDate,
        anchorDate: date,
        userMessage: message,
      });
      if (extras.text) {
        contextBlock = `${contextBlock}\n\n${extras.text}`;
        slicesApplied = extras.slices;
      }
    }
  }

  const turnBlock = afterActions ? formatTurnActionsBlock(metadata, activityNotes) : '';
  if (turnBlock) {
    contextBlock = `${contextBlock}\n\n${turnBlock}`;
  }

  if (afterActions && Array.isArray(metadata.actions) && (metadata.actions as string[]).includes('log_workout')) {
    const dayBlock = await fetchTrainingDayChatBlock(userId, {
      triageDate: date,
      anchorDate: date,
      userMessage: 'today',
    });
    contextBlock = `${contextBlock}\n\n## Today training day (after save)\n${dayBlock}`;
  }

  return { contextBlock, slicesApplied };
}
