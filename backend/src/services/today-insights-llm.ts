import type { TodayCoachBrief, TodayInsightSection } from '@ai-fitness-os/shared';
import { TODAY_INSIGHTS_SCHEMA } from '@ai-fitness-os/shared';
import { underscoreToSpace } from '@ai-fitness-os/shared';
import OpenAI from 'openai';
import { isLlmConfigured, llmBriefModel, logLlmError } from './llm-config';
import { jsonSchemaResponseFormat } from './llm-response-format';
import { TODAY_INSIGHTS_SYSTEM_PROMPT } from '../prompts';
import type { WhoopDayDetail } from './whoop-detail';
import { formatSleepStages, formatWhoopWorkoutLine } from './whoop-detail';
import {
  formatAthleteContextForToday,
  type AthleteContext,
} from './athlete-context';
import type { CardioSession } from '@ai-fitness-os/shared';
import { buildTodayBriefFingerprint, todayBriefCacheKey, todayBriefCachePrefix } from './today-brief-cache';
import { invalidateAthleteContextCache } from './athlete-context-cache';
import { macroTargetsFromCalories, buildMacroProgress } from './nutrition-macro-status';
import { invalidateNutritionInsightCache } from './nutrition-insights-llm';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || 'sk-test' });

const briefCache = new Map<string, { brief: TodayCoachBrief; at: number }>();
const CACHE_TTL_MS = 30 * 60 * 1000;

/** Snapshot passed to Today LLM — avoids circular import with today-dashboard. */
export interface TodayBriefInput {
  date: string;
  headline: string;
  verdict: string;
  dayType: string;
  recoveryBand: string;
  calorieAdjustmentReason: string | null;
  nutrition: {
    caloriesEaten: number;
    caloriesTarget: number;
    caloriesRemaining: number;
    proteinEaten: number;
    proteinTarget: number;
    proteinRemaining: number;
    fatEaten: number;
    carbsEaten: number;
    meals: Array<{
      mealType: string;
      summary: string | null;
      calories: number;
      protein: number;
      fat?: number;
      carbs?: number;
    }>;
  };
  readiness: {
    whoopRecoveryPct: number | null;
    whoopSleepScore: number | null;
    sleepHours: number | null;
    hrvMs: number | null;
    hrvVsBaselinePct: number | null;
    restingHr: number | null;
  };
  load: {
    strainToday: number | null;
    strain7dAvg: number | null;
    weeklyHardDays: number;
    weeklyCardioMinutes: number;
    weeklyCardioGoalMinutes: number;
    weeklyRunKm: number;
    weeklyRideKm: number;
    activeCalories: number | null;
  };
  training: {
    todayWorkouts: Array<{ type: string; volumeKg: number }>;
    yesterdayType: string | null;
    todayActivities?: Array<{ title: string; kind: string }>;
    yesterdayActivities?: Array<{ title: string; kind: string }>;
  };
  recommendations: { workout: string; cardio: string; recovery: string };
  insights: Array<{ type: string; text: string }>;
  activeInjuries: Array<{ body_area: string; status: string }>;
  topSoreness: Array<[string, number]>;
  wearable: {
    whoopConnected: boolean;
    trend?: Array<{ date: string; recovery: number | null; strain: number | null }>;
  };
  cardio?: {
    connected: boolean;
    weeklyMinutes?: number;
    todaySessions?: Array<{ summary: string }>;
  };
}

export function buildTodayLlmContext(dashboard: TodayBriefInput, whoopDetail: WhoopDayDetail | null): string {
  const lines: string[] = [
    '## Today',
    `Date: ${dashboard.date}`,
    `Verdict: ${dashboard.verdict}`,
    `Day type: ${dashboard.dayType}`,
    `Recovery band: ${dashboard.recoveryBand}`,
    `Headline (rules): ${dashboard.headline}`,
    '',
    '## Nutrition',
    `Eaten ${dashboard.nutrition.caloriesEaten}/${dashboard.nutrition.caloriesTarget} kcal (${dashboard.nutrition.caloriesRemaining} left)`,
    `Protein ${dashboard.nutrition.proteinEaten}/${dashboard.nutrition.proteinTarget}g (${dashboard.nutrition.proteinRemaining}g left)`,
    `Fat ${dashboard.nutrition.fatEaten}g · Carbs ${dashboard.nutrition.carbsEaten}g`,
    dashboard.calorieAdjustmentReason ? `Calorie note: ${dashboard.calorieAdjustmentReason}` : '',
    dashboard.nutrition.meals.length
      ? `Meals today: ${dashboard.nutrition.meals.map((m) => `${m.mealType} ${m.summary ?? 'logged'} (${m.calories} kcal)`).join('; ')}`
      : 'No meals logged yet.',
    '',
    '## WHOOP',
  ];

  if (dashboard.wearable.whoopConnected) {
    if (dashboard.readiness.whoopRecoveryPct != null) {
      lines.push(`Recovery: ${Math.round(dashboard.readiness.whoopRecoveryPct)}%`);
    }
    if (dashboard.load.strainToday != null) lines.push(`Strain today: ${dashboard.load.strainToday}`);
    if (dashboard.load.strain7dAvg != null) lines.push(`Strain 7d avg: ${dashboard.load.strain7dAvg}`);
    if (dashboard.readiness.whoopSleepScore != null) {
      lines.push(`Sleep score: ${Math.round(dashboard.readiness.whoopSleepScore)}%`);
    }
    if (dashboard.readiness.sleepHours != null) lines.push(`Sleep hours: ${dashboard.readiness.sleepHours}`);
    if (dashboard.readiness.hrvMs != null) lines.push(`HRV: ${Math.round(dashboard.readiness.hrvMs)} ms`);
    if (dashboard.readiness.hrvVsBaselinePct != null) {
      lines.push(`HRV vs baseline: ${dashboard.readiness.hrvVsBaselinePct}%`);
    }
    if (dashboard.readiness.restingHr != null) lines.push(`Resting HR: ${Math.round(dashboard.readiness.restingHr)} bpm`);
    if (dashboard.load.activeCalories != null) lines.push(`Active burn: ${dashboard.load.activeCalories} kcal`);
    if (whoopDetail?.sleepStages) {
      lines.push(`Sleep stages: ${formatSleepStages(whoopDetail.sleepStages)}`);
    }
    if (whoopDetail?.workouts.length) {
      lines.push('WHOOP workouts today:');
      for (const w of whoopDetail.workouts) lines.push(`  - ${formatWhoopWorkoutLine(w)}`);
    }
    if (dashboard.wearable.trend?.length) {
      const trend = dashboard.wearable.trend
        .map((d) => `${d.date}: ${d.recovery ?? '-'}% recovery, strain ${d.strain ?? '-'}`)
        .join('; ');
      lines.push(`7-day trend: ${trend}`);
    }
  } else {
    lines.push('Not connected.');
  }

  lines.push(
    '',
    '## Training load',
    `Hard days (7d): ${dashboard.load.weeklyHardDays}`,
    `Cardio minutes (7d): ${dashboard.load.weeklyCardioMinutes} (goal ${dashboard.load.weeklyCardioGoalMinutes})`,
    `${dashboard.load.weeklyRunKm} km run · ${dashboard.load.weeklyRideKm} km ride`,
    dashboard.training.todayWorkouts.length
      ? `Lifts today: ${dashboard.training.todayWorkouts.map((w) => `${w.type} ${w.volumeKg}kg vol`).join('; ')}`
      : `No lifts logged${dashboard.training.yesterdayType ? ` · yesterday ${dashboard.training.yesterdayType}` : ''}.`,
    dashboard.training.todayActivities?.length
      ? `Activities today: ${dashboard.training.todayActivities.map((a) => a.title).join(', ')}`
      : dashboard.training.yesterdayActivities?.length
        ? `Activities yesterday: ${dashboard.training.yesterdayActivities.map((a) => a.title).join(', ')}`
        : '',
    '',
    '## Coach recommendations (pre-computed — prefer these)',
    `Training: ${dashboard.recommendations.workout}`,
    `Cardio: ${dashboard.recommendations.cardio}`,
    `Recovery: ${dashboard.recommendations.recovery}`,
    '',
    '## Rules insights',
    dashboard.insights.length
      ? dashboard.insights.map((i) => `[${i.type}] ${i.text}`).join('\n')
      : 'None',
    '',
    '## Constraints',
    dashboard.activeInjuries.length
      ? dashboard.activeInjuries.map((i) => `${i.body_area} (${i.status})`).join(', ')
      : 'None',
    dashboard.topSoreness.length
      ? `Soreness: ${dashboard.topSoreness.map(([m, s]) => `${m} ${s}/10`).join(', ')}`
      : ''
  );

  if (dashboard.cardio?.connected) {
    lines.push(
      '',
      '## Strava',
      `Weekly cardio: ${dashboard.cardio.weeklyMinutes ?? dashboard.load.weeklyCardioMinutes} min`,
      dashboard.cardio.todaySessions?.length
        ? `Today: ${dashboard.cardio.todaySessions.map((s) => s.summary).join('; ')}`
        : 'No Strava sessions today.'
    );
  }

  return lines.filter(Boolean).join('\n');
}

export function buildDeterministicHeroSummary(
  dashboard: TodayBriefInput,
  signals: HeroInsightSignals
): string {
  const changed = pickChangeSentence(signals, dashboard);
  const macro = buildMacroInsightSentenceCompact(dashboard);
  const next = pickNextSentence(signals, dashboard);
  return [changed, macro, next].filter(Boolean).join(' ');
}

/** Glanceable macro line for Today hero (not chat depth). */
export function buildMacroInsightSentenceCompact(dashboard: TodayBriefInput): string {
  const n = dashboard.nutrition;
  const targets = macroTargetsFromCalories(n.caloriesTarget, n.proteinTarget);
  const dayTotalOnly = nutritionIsDayTotalOnly(n.meals);

  if (!n.meals.length) {
    return `Nothing logged yet. ${n.caloriesTarget} kcal and ${n.proteinTarget}g protein to work with.`;
  }

  const fatOver = n.fatEaten > targets.fatG;
  const proteinHit = n.proteinEaten >= n.proteinTarget;
  const base = `${n.caloriesEaten}/${n.caloriesTarget} kcal, ${n.proteinEaten}/${n.proteinTarget}g protein`;
  const tags: string[] = [];

  if (fatOver) tags.push(`fat over at ${n.fatEaten}g`);
  else if (n.proteinRemaining > 10) tags.push(`${Math.round(n.proteinRemaining)}g protein left`);
  else if (proteinHit) tags.push('protein banked');

  const lastMeal = n.meals[n.meals.length - 1];
  let mealRef = '';
  if (dayTotalOnly) mealRef = ', day macro total';
  else if (lastMeal?.summary && fatOver) mealRef = ` after ${lastMeal.mealType}`;

  if (tags.length) return `${base}${mealRef}: ${tags.join(', ')}.`;
  return `${base}${mealRef}, macros on track.`;
}

/** Detailed macro read — for tests and internal context; Today hero uses compact. */
export function buildMacroInsightSentence(dashboard: TodayBriefInput): string {
  const n = dashboard.nutrition;
  const targets = macroTargetsFromCalories(n.caloriesTarget, n.proteinTarget);
  const hour = new Date().getHours();
  const macros = buildMacroProgress({
    caloriesEaten: n.caloriesEaten,
    caloriesTarget: n.caloriesTarget,
    proteinEaten: n.proteinEaten,
    proteinTarget: n.proteinTarget,
    fatEaten: n.fatEaten,
    carbsEaten: n.carbsEaten,
    fiberEaten: 0,
    fatTarget: targets.fatG,
    carbsTarget: targets.carbsG,
    fiberTarget: targets.fiberG,
    isToday: true,
    hour,
  });
  const cal = macros.find((m) => m.key === 'calories')!;
  const protein = macros.find((m) => m.key === 'protein')!;
  const fat = macros.find((m) => m.key === 'fat')!;
  const carbs = macros.find((m) => m.key === 'carbs')!;
  const dayTotalOnly = nutritionIsDayTotalOnly(n.meals);
  const parts: string[] = [];

  if (!n.meals.length) {
    return `Nothing logged yet. You've got ${n.caloriesTarget} kcal and ${n.proteinTarget}g protein to work with today.`;
  }

  parts.push(
    `On food you're at ${n.caloriesEaten} of ${n.caloriesTarget} kcal (${n.caloriesRemaining} left) and ${n.proteinEaten}g of ${n.proteinTarget}g protein.`
  );

  const friction: string[] = [];
  if (fat.status === 'over') friction.push(`fat is high at ${n.fatEaten}g vs ~${targets.fatG}g target`);
  if (carbs.status === 'over') friction.push(`carbs are over at ${n.carbsEaten}g vs ~${targets.carbsG}g`);
  if (protein.status === 'behind' && n.proteinRemaining > 5) {
    friction.push(`protein is still ${Math.round(n.proteinRemaining)}g short`);
  } else if (protein.status === 'over') {
    friction.push(`protein is already above target`);
  }

  if (friction.length) {
    parts.push(`The friction is ${friction.join(' and ')}.`);
  } else if (protein.status === 'win' && cal.status !== 'over') {
    parts.push(`Macros look balanced so far with room to finish the day clean.`);
  }

  const lastMeal = n.meals[n.meals.length - 1];
  if (lastMeal?.summary && !dayTotalOnly && n.meals.length <= 2) {
    const mealFat = lastMeal.fat ?? 0;
    const mealProtein = lastMeal.protein ?? 0;
    if (mealFat >= 25 || mealProtein >= 40) {
      parts.push(
        `Your ${lastMeal.mealType} (${lastMeal.summary}) landed at ${mealProtein}g protein and ${mealFat}g fat.`
      );
    }
  } else if (dayTotalOnly && n.meals.length === 1) {
    parts.push(`That's a full-day macro snapshot, not one meal.`);
  }

  if (fat.status === 'over' && n.caloriesRemaining > 80) {
    parts.push(
      `With ${Math.round(n.caloriesRemaining)} kcal left, lean protein fits better than more oil, cheese, or nuts.`
    );
  } else if (n.proteinRemaining > 20 && n.caloriesRemaining > 100) {
    parts.push(
      `You've got ~${Math.round(n.proteinRemaining)}g protein to bank inside ${Math.round(n.caloriesRemaining)} kcal if you keep fat light.`
    );
  } else if (cal.status === 'win' && protein.status === 'win' && n.caloriesRemaining > 50) {
    parts.push(`You're in a good spot to close the day without forcing extra food.`);
  }

  return parts.join(' ');
}

function formatMacroBriefContext(dashboard: TodayBriefInput): string {
  const n = dashboard.nutrition;
  const targets = macroTargetsFromCalories(n.caloriesTarget, n.proteinTarget);
  const hour = new Date().getHours();
  const macros = buildMacroProgress({
    caloriesEaten: n.caloriesEaten,
    caloriesTarget: n.caloriesTarget,
    proteinEaten: n.proteinEaten,
    proteinTarget: n.proteinTarget,
    fatEaten: n.fatEaten,
    carbsEaten: n.carbsEaten,
    fiberEaten: 0,
    fatTarget: targets.fatG,
    carbsTarget: targets.carbsG,
    fiberTarget: targets.fiberG,
    isToday: true,
    hour,
  });
  const lines = [
    '## Macro picture (distill into 1 tight line for hero_summary; full detail lives in Coach chat)',
    `Calories: ${n.caloriesEaten}/${n.caloriesTarget} kcal (${n.caloriesRemaining} remaining), status: ${macros.find((m) => m.key === 'calories')!.statusLabel}`,
    `Protein: ${n.proteinEaten}/${n.proteinTarget}g (${n.proteinRemaining}g remaining), status: ${macros.find((m) => m.key === 'protein')!.statusLabel}`,
    `Fat: ${n.fatEaten}g eaten vs ~${targets.fatG}g target, status: ${macros.find((m) => m.key === 'fat')!.statusLabel}`,
    `Carbs: ${n.carbsEaten}g eaten vs ~${targets.carbsG}g target, status: ${macros.find((m) => m.key === 'carbs')!.statusLabel}`,
  ];
  if (n.meals.length) {
    lines.push('Per meal:');
    for (const m of n.meals) {
      lines.push(
        `  - ${m.mealType}: ${m.summary ?? 'logged'}, ${m.calories} kcal, ${m.protein}g P, ${m.fat ?? 0}g F, ${m.carbs ?? 0}g C`
      );
    }
  }
  return lines.join('\n');
}

export interface HeroInsightSignals {
  change: string[];
  wins: string[];
  next: string[];
}

function isDayTotalMacroLog(meal: { summary: string | null }): boolean {
  const label = meal.summary?.toLowerCase() ?? '';
  return label.includes('day total') || label.includes('macro estimate');
}

function nutritionIsDayTotalOnly(meals: TodayBriefInput['nutrition']['meals']): boolean {
  return meals.length > 0 && meals.every(isDayTotalMacroLog);
}

/** Offline fallback only — not fed to the LLM. */
export function buildHeroInsightSignals(
  ctx: AthleteContext,
  dashboard: TodayBriefInput,
  whoopTrend?: Array<{ date: string; recovery: number | null; strain: number | null }>
): HeroInsightSignals {
  const f = ctx.facts;
  const n = dashboard.nutrition;
  const macroTargets = macroTargetsFromCalories(n.caloriesTarget, n.proteinTarget);
  const fatOver = n.fatEaten > macroTargets.fatG;
  const proteinHit = n.proteinEaten >= n.proteinTarget;
  const dayTotalOnly = nutritionIsDayTotalOnly(n.meals);
  const hour = new Date().getHours();
  const proteinPace = n.proteinTarget > 0 ? n.proteinEaten / n.proteinTarget : 0;
  const expectedPace = hour >= 18 ? 0.75 : hour >= 14 ? 0.55 : hour >= 10 ? 0.35 : 0.15;

  const change: string[] = [];
  const wins: string[] = [];
  const next: string[] = [];

  const todayRecovery = f.recovery.whoopRecoveryPct;
  const yesterdayRecovery = whoopTrend
    ?.filter((d) => d.date < ctx.date)
    .sort((a, b) => b.date.localeCompare(a.date))[0]?.recovery ?? null;
  if (todayRecovery != null && yesterdayRecovery != null) {
    const delta = todayRecovery - yesterdayRecovery;
    if (delta >= 10) change.push('Recovery bounced back overnight. Your body handled yesterday better than expected.');
    else if (delta <= -10) change.push('Recovery slipped after yesterday. Today is more of a payback day.');
    else if (delta < -5) change.push('Recovery is a bit lower than yesterday. Nothing scary, just respect it.');
  }

  const yesterdayActs = dashboard.training.yesterdayActivities ?? [];
  const todayActs = dashboard.training.todayActivities ?? [];
  if (yesterdayActs.length && !todayActs.length) {
    const label = yesterdayActs[0]?.title ?? 'yesterday\'s session';
    if (!change.length) change.push(`Yesterday's ${label.toLowerCase()} is still in your legs. Today reads like a carry-over day.`);
  }
  if (dashboard.load.weeklyHardDays >= 2 && !change.length) {
    change.push('Hard sessions are piling up this week. Better to manage load than add more.');
  }

  const lastMeal = n.meals[n.meals.length - 1];
  if (dayTotalOnly && fatOver) {
    change.push(
      `Today's macro total is over on fat (${Math.round(n.fatEaten)}g vs ~${macroTargets.fatG}g target). Work calories and protein, not meal timing.`
    );
  } else if (dayTotalOnly && n.meals.length === 1 && !change.length) {
    change.push('You logged today as one macro total. That is your full nutrition picture.');
  } else if (lastMeal?.summary && fatOver && !isDayTotalMacroLog(lastMeal)) {
    change.push(`That ${lastMeal.mealType} (${lastMeal.summary}) ran fat high and changed how the day looks.`);
  } else if (n.meals.length === 1 && !change.length && !dayTotalOnly) {
    change.push('Only one meal in so far. The rest of the day still decides if you hit the plan.');
  }

  if (!change.length) {
    const posture =
      dashboard.verdict === 'push' ? 'green light to train' : dashboard.verdict === 'cap' ? 'train smart, not all-out' : 'recovery-first day';
    change.push(`Today shapes up as a ${posture} based on sleep, load, and how you have eaten so far`);
  }

  if (proteinHit) wins.push("Protein's banked. That's the hard one on a cut.");
  else if (dayTotalOnly && proteinPace >= 0.85) {
    wins.push('Protein looks solid in today\'s macro total.');
  } else if (!dayTotalOnly && proteinPace >= expectedPace) {
    wins.push('Protein is on pace for this time of day.');
  }
  if (n.caloriesRemaining > 0 && fatOver) wins.push('You still have calorie room even with fat a bit high. The day is not blown.');
  if (todayRecovery != null && todayRecovery >= 67) wins.push('Recovery is in a trainable zone.');
  if (f.recovery.hrvVsBaselinePct != null && f.recovery.hrvVsBaselinePct >= 0) {
    wins.push('HRV looks settled, at or above your baseline.');
  }
  if (!n.meals.length) wins.push('Nothing logged yet. You can still nail nutrition today.');
  if (!wins.length) wins.push('You are still inside calorie range with time to correct course.');

  if (fatOver && dayTotalOnly) {
    if (n.proteinRemaining > 15) {
      next.push(
        `Fat's the gap. Try to get ~${Math.round(n.proteinRemaining)}g more protein inside your remaining ${Math.round(n.caloriesRemaining)} kcal, lean sources first.`
      );
    } else if (n.caloriesRemaining > 100) {
      next.push('Fat\'s the gap. Spend remaining calories on lean protein, not extra oil, cheese, or nuts.');
    } else {
      next.push('Fat came in high today. Next time you eat, go protein-first and easy on added fat.');
    }
  } else if (fatOver) {
    next.push('If dinner\'s still ahead, keep it lean. Protein first, easy on oil, cheese, and nuts.');
  } else if (dayTotalOnly && n.proteinRemaining > 15) {
    next.push(`You've got ~${Math.round(n.proteinRemaining)}g protein left to fit in ${Math.round(n.caloriesRemaining)} kcal.`);
  } else if (n.proteinRemaining > 40) next.push('Next meal: lean protein, minimal added fat.');
  else if (dashboard.verdict === 'cap') next.push('Upper accessories or an easy walk. Skip heavy legs and sprints.');
  else if (dashboard.verdict === 'recover') next.push('Rest or easy movement only. No hard intervals or heavy lifting.');
  else {
    const workoutRec = dashboard.recommendations.workout;
    next.push(workoutRec.endsWith('.') ? workoutRec.slice(0, -1) : workoutRec);
  }

  if (ctx.activeInjuries.length) {
    next.unshift(`Ease up on ${underscoreToSpace(ctx.activeInjuries[0].body_area)} today. Don't test it hard.`);
  }

  return { change, wins, next };
}

function pickChangeSentence(signals: HeroInsightSignals, _dashboard: TodayBriefInput): string {
  return signals.change[0] ?? 'Still early. Your next log or session will sharpen the picture.';
}

function pickWinSentence(signals: HeroInsightSignals, _dashboard: TodayBriefInput): string {
  return signals.wins[0] ?? 'Staying logged in and checking the plan is the win so far.';
}

function pickNextSentence(signals: HeroInsightSignals, _dashboard: TodayBriefInput): string {
  return signals.next[0] ?? 'Pick your next meal or session deliberately rather than drifting.';
}

/** Deterministic hero copy — used only when LLM is unavailable. */
export function rulesFallbackBrief(
  dashboard: TodayBriefInput,
  athleteContext?: AthleteContext,
  whoopTrend?: Array<{ date: string; recovery: number | null; strain: number | null }>
): TodayCoachBrief {
  const signals = athleteContext
    ? buildHeroInsightSignals(athleteContext, dashboard, whoopTrend)
    : { change: [], wins: [], next: [] };
  const sections: TodayInsightSection[] = [];

  const recoveryBullets: string[] = [];
  if (dashboard.readiness.whoopRecoveryPct != null) {
    recoveryBullets.push(`WHOOP recovery ${Math.round(dashboard.readiness.whoopRecoveryPct)}%`);
  }
  if (dashboard.readiness.whoopSleepScore != null) {
    recoveryBullets.push(`Sleep score ${Math.round(dashboard.readiness.whoopSleepScore)}%`);
  }
  if (dashboard.readiness.sleepHours != null) {
    recoveryBullets.push(`Sleep ${dashboard.readiness.sleepHours}h`);
  }
  if (dashboard.readiness.hrvVsBaselinePct != null) {
    recoveryBullets.push(`HRV ${dashboard.readiness.hrvVsBaselinePct > 0 ? '+' : ''}${Math.round(dashboard.readiness.hrvVsBaselinePct)}% vs baseline`);
  }
  recoveryBullets.push(`Recovery band: ${dashboard.recoveryBand}`);

  sections.push({
    title: 'Recovery',
    summary: dashboard.recommendations.recovery,
    bullets: recoveryBullets.slice(0, 4),
  });

  const trainingBullets: string[] = [
    dashboard.recommendations.cardio,
    dashboard.load.strainToday != null ? `Strain today: ${dashboard.load.strainToday}` : 'No strain data yet',
    `${dashboard.load.weeklyHardDays} hard day(s) in the last 7 days`,
    `${dashboard.load.weeklyCardioMinutes}/${dashboard.load.weeklyCardioGoalMinutes} min cardio this week`,
  ].filter(Boolean);

  const recent =
    dashboard.training.todayActivities?.length
      ? dashboard.training.todayActivities
      : dashboard.training.yesterdayActivities;
  if (recent?.length) {
    const when = dashboard.training.todayActivities?.length ? 'Today' : 'Yesterday';
    trainingBullets.push(`${when}: ${recent.map((a) => a.title).join(', ')}`);
  }

  sections.push({
    title: 'Training',
    summary: dashboard.recommendations.workout,
    bullets: trainingBullets.slice(0, 4),
  });

  const nutritionBullets: string[] = [
    `${dashboard.nutrition.caloriesRemaining} kcal remaining`,
    `${dashboard.nutrition.proteinRemaining}g protein remaining`,
  ];
  if (dashboard.nutrition.meals.length) {
    nutritionBullets.push(`${dashboard.nutrition.meals.length} meal(s) logged today`);
    const last = dashboard.nutrition.meals[dashboard.nutrition.meals.length - 1];
    if (last?.summary) {
      nutritionBullets.push(
        isDayTotalMacroLog(last) ? 'Log type: day macro total' : `Last log: ${last.summary}`
      );
    }
  } else {
    nutritionBullets.push('No meals logged yet. Log food to tighten targets.');
  }

  sections.push({
    title: 'Nutrition',
    summary: buildMacroInsightSentenceCompact(dashboard),
    bullets: nutritionBullets.slice(0, 4),
  });

  const flagBullets = dashboard.insights
    .filter((i) => i.type === 'block' || i.type === 'warn' || i.type === 'cap')
    .map((i) => i.text)
    .slice(0, 4);
  if (dashboard.topSoreness.length) {
    flagBullets.push(
      `Soreness: ${dashboard.topSoreness.map(([m, s]) => `${underscoreToSpace(m)} ${s}/10`).join(', ')}`
    );
  }
  if (dashboard.activeInjuries.length) {
    flagBullets.push(
      `Injuries: ${dashboard.activeInjuries.map((i) => `${underscoreToSpace(i.body_area)} (${i.status})`).join(', ')}`
    );
  }
  if (flagBullets.length) {
    sections.push({
      title: 'Constraints',
      summary: 'Active limits and flags shaping today\'s plan.',
      bullets: flagBullets.slice(0, 4),
    });
  }

  const suggest = dashboard.insights.filter((i) => i.type === 'suggest').map((i) => i.text);
  if (suggest.length) {
    sections.push({
      title: 'Opportunities',
      summary: 'Small wins that fit today\'s recovery and schedule.',
      bullets: suggest.slice(0, 4),
    });
  }

  const block = dashboard.insights.find((i) => i.type === 'block');
  const priorityAction = block
    ? block.text
    : dashboard.nutrition.proteinRemaining > 40
      ? `Prioritize ${Math.round(dashboard.nutrition.proteinRemaining)}g protein today`
      : dashboard.recommendations.workout.split('.')[0];

  const heroSummary = buildDeterministicHeroSummary(dashboard, signals);

  return {
    headline: dashboard.headline,
    heroSummary,
    priorityAction,
    sections,
    source: 'fallback',
  };
}

export function athleteContextToTodayBriefInput(
  ctx: AthleteContext,
  extras: {
    headline: string;
    verdict: string;
    insights: Array<{ type: string; text: string }>;
    cardioGoalMinutes: number;
    meals?: TodayBriefInput['nutrition']['meals'];
  }
): TodayBriefInput {
  const f = ctx.facts;
  return {
    date: ctx.date,
    headline: extras.headline,
    verdict: extras.verdict,
    dayType: f.dayType,
    recoveryBand: f.recovery.band,
    calorieAdjustmentReason: f.calorieAdjustmentReason,
    nutrition: {
      caloriesEaten: f.nutrition.caloriesEaten,
      caloriesTarget: f.nutrition.caloriesTarget,
      caloriesRemaining: f.nutrition.caloriesRemaining,
      proteinEaten: f.nutrition.proteinEaten,
      proteinTarget: f.nutrition.proteinTarget,
      proteinRemaining: f.nutrition.proteinRemaining,
      fatEaten: f.nutrition.fatEaten,
      carbsEaten: f.nutrition.carbsEaten,
      meals: extras.meals ?? [],
    },
    readiness: {
      whoopRecoveryPct: f.recovery.whoopRecoveryPct,
      whoopSleepScore: f.recovery.whoopSleepScore,
      sleepHours: f.recovery.sleepHours,
      hrvMs: f.recovery.hrvMs,
      hrvVsBaselinePct: f.recovery.hrvVsBaselinePct,
      restingHr: f.recovery.restingHr,
    },
    load: {
      strainToday: f.load.strainToday,
      strain7dAvg: f.load.strain7dAvg,
      weeklyHardDays: f.load.weeklyHardDays,
      weeklyCardioMinutes: f.load.weeklyCardioMinutes,
      weeklyCardioGoalMinutes: extras.cardioGoalMinutes,
      weeklyRunKm: f.load.weeklyRunKm,
      weeklyRideKm: f.load.weeklyRideKm,
      activeCalories: f.load.activeCalories,
    },
    training: {
      todayWorkouts: ctx.todayWorkouts.map((w) => ({ type: w.type, volumeKg: w.volumeKg })),
      yesterdayType: ctx.recommendationInput.yesterdayWorkoutType,
      todayActivities: ctx.todayActivities.map((a) => ({ title: a.title, kind: a.kind })),
      yesterdayActivities: ctx.yesterdayActivities.map((a) => ({ title: a.title, kind: a.kind })),
    },
    recommendations: f.recommendations,
    insights: extras.insights,
    activeInjuries: ctx.activeInjuries,
    topSoreness: ctx.topSoreness,
    wearable: {
      whoopConnected: f.wearable.whoopConnected,
    },
    cardio: ctx.recommendationInput.cardio?.connected
      ? {
          connected: true,
          weeklyMinutes: ctx.recommendationInput.cardio.weeklyMinutes,
          todaySessions: ctx.recommendationInput.cardio.todaySessions.map((s: CardioSession) => ({
            summary: `${s.sport} ${s.durationMin}min`,
          })),
        }
      : { connected: false },
  };
}

export async function generateTodayCoachBrief(
  userId: string,
  athleteContext: AthleteContext,
  extras: {
    headline: string;
    verdict: string;
    insights: Array<{ type: string; text: string }>;
    cardioGoalMinutes: number;
    whoopTrend?: Array<{ date: string; recovery: number | null; strain: number | null }>;
    meals?: TodayBriefInput['nutrition']['meals'];
    userName?: string | null;
  }
): Promise<TodayCoachBrief> {
  const fingerprint = buildTodayBriefFingerprint(athleteContext, {
    verdict: extras.verdict,
    insights: extras.insights,
  });
  const cacheKey = todayBriefCacheKey(userId, athleteContext.date, fingerprint);
  const cached = briefCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.brief;
  }

  const dashboard = athleteContextToTodayBriefInput(athleteContext, extras);
  const fallback = rulesFallbackBrief(dashboard, athleteContext, extras.whoopTrend);

  if (!isLlmConfigured()) {
    briefCache.set(cacheKey, { brief: fallback, at: Date.now() });
    return fallback;
  }

  try {
    const context = [
      formatAthleteContextForToday(athleteContext, {
        ...extras,
        whoopTrend: extras.whoopTrend,
      }),
      formatMacroBriefContext(dashboard),
      extras.meals?.length
        ? [
            '',
            '## Meals logged today',
            ...extras.meals.map(
              (m) =>
                `- ${m.mealType}: ${m.summary ?? 'logged'} (${m.calories} kcal, ${m.protein}g protein, ${m.fat ?? 0}g fat)`
            ),
          ].join('\n')
        : '',
    ].join('\n');
    const response = await openai.chat.completions.create({
      model: llmBriefModel(),
      messages: [
        { role: 'system', content: TODAY_INSIGHTS_SYSTEM_PROMPT },
        {
          role: 'user',
          content: `${context}\n\nWrite today's brief. hero_summary is a 2 to 3 sentence Today hero headline only (hook + one tight macro line + next step). Not chat depth. Athletes open Coach for full detail. No em dashes.`,
        },
      ],
      response_format: jsonSchemaResponseFormat(TODAY_INSIGHTS_SCHEMA, 'today-brief'),
    });

    const raw = JSON.parse(response.choices[0]?.message?.content || '{}');
    const brief: TodayCoachBrief = {
      headline: String(raw.headline || fallback.headline),
      heroSummary: String(raw.hero_summary || fallback.heroSummary),
      priorityAction: String(raw.priority_action || fallback.priorityAction),
      sections: Array.isArray(raw.sections)
        ? raw.sections.map((s: { title?: string; summary?: string; bullets?: string[] }) => ({
            title: String(s.title ?? 'Insight'),
            summary: String(s.summary ?? ''),
            bullets: Array.isArray(s.bullets) ? s.bullets.map(String).slice(0, 4) : [],
          }))
        : fallback.sections,
      source: 'llm',
    };

    briefCache.set(cacheKey, { brief, at: Date.now() });
    return brief;
  } catch (err) {
    logLlmError('today-brief', err);
    briefCache.set(cacheKey, { brief: fallback, at: Date.now() });
    return fallback;
  }
}

/** Invalidate cached briefs after logs, syncs, or profile changes. */
export function invalidateTodayBriefCache(userId: string, date?: string) {
  const prefix = todayBriefCachePrefix(userId, date);
  for (const key of briefCache.keys()) {
    if (key.startsWith(prefix)) briefCache.delete(key);
  }
  invalidateAthleteContextCache(userId, date);
  invalidateNutritionInsightCache(userId, date);
}
