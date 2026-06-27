import type { CardioSession } from '@ai-fitness-os/shared';
import { parseMergedCardioId, underscoreToSpace } from '@ai-fitness-os/shared';

import { formatCardioSummary } from './cardio-context';
import { type WhoopWorkoutDetail } from './whoop-detail';

import { sessionOverlapsWhoopWorkout } from './wearable-dedup';

import type { ImportedWorkoutRow } from './cardio-context';

import { pickActivityCalories } from './calorie-burn';

import {

  cardioActivityTitle,

  findStravaIndexForLogged,

  findWhoopIndexByLink,

  findWhoopIndexForLoggedCardio,

  findWhoopIndexForLoggedStrength,

  formatMergedCardioDetail,

  formatMergedStrengthDetail,

  isLoggedCardioType,

  isStrengthWhoopSport,

  isStrengthStravaSport,

  isWhoopCardioSport,

  looksLikeCardioText,

  markWhoopIndexByLink,

  parseDurationMinFromText,

  type WhoopWorkoutLink,
  type StravaSessionLink,
  whoopLinkToDetail,
} from './activity-wearable-sync';
import { formatWhoopWorkoutLine, normalizeLocalTime } from './whoop-detail';

export type TodayActivitySource = 'logged' | 'whoop' | 'strava';



export interface TodayActivity {

  id: string;

  kind: 'strength' | 'cardio';

  sources: TodayActivitySource[];

  title: string;

  detail: string;

  meta: string | null;

  startTime: string | null;

  caloriesKcal: number | null;

}



interface LoggedWorkoutRow {

  workout_type: string;

  total_volume_kg: number;

  fatigue_score: number;

  muscle_groups_json: Record<string, number>;

  tags: string[];

  raw_input_text: string | null;

  duration_min?: number | null;

  started_at?: string | null;

  estimated_calories_kcal?: number | null;

  whoop_link_json?: WhoopWorkoutLink | null;

  strava_link_json?: StravaSessionLink | null;

}



export interface BuildTodayActivitiesInput {

  loggedWorkouts: LoggedWorkoutRow[];

  stravaSessions: CardioSession[];

  whoopWorkouts: WhoopWorkoutDetail[];

  date?: string;

}



function whoopToImported(w: WhoopWorkoutDetail): ImportedWorkoutRow {

  return {

    type: w.type,

    durationMin: w.durationMin,

    avgHr: w.avgHr ?? undefined,

    maxHr: w.maxHr ?? undefined,

    calories: w.calories ?? undefined,

    startTimeLocal: w.startTimeLocal ?? undefined,

  };

}



function formatTitle(sport: string): string {

  return underscoreToSpace(sport);

}



function mergeCardioDetail(session: CardioSession, whoop: WhoopWorkoutDetail): string {

  const parts = [formatCardioSummary(session)];

  if (whoop.strain != null && !parts[0].includes('strain')) {

    parts.push(`WHOOP strain ${whoop.strain.toFixed(1)}`);

  }

  return parts.join(' · ');

}



function activityMeta(durationMin: number | null, startTime: string | null): string | null {

  const bits: string[] = [];

  const time = normalizeLocalTime(startTime);

  if (time) bits.push(time);

  if (durationMin != null && durationMin > 0) bits.push(`${durationMin} min`);

  return bits.length ? bits.join(' · ') : null;

}



function sortKey(startTime: string | null): string {

  return normalizeLocalTime(startTime) ?? '99:99';

}



function startTimeFromLogged(startedAt: string | null | undefined): string | null {

  if (!startedAt) return null;

  const d = new Date(startedAt);

  if (Number.isNaN(d.getTime())) return null;

  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;

}



function isLoggedStrengthRow(w: LoggedWorkoutRow): boolean {

  if (isLoggedCardioType(w.workout_type) || looksLikeCardioText(w.raw_input_text)) return false;

  return true;

}



function loggedDuration(w: LoggedWorkoutRow): number | null {

  if (w.duration_min != null && w.duration_min > 0) return w.duration_min;

  return parseDurationMinFromText(w.raw_input_text);

}



function loggedMatchPayload(w: LoggedWorkoutRow) {

  return {

    workout_type: w.workout_type,

    duration_min: loggedDuration(w),

    started_at: w.started_at,

    raw_input_text: w.raw_input_text,

  };

}



function manualBurnKcal(w: LoggedWorkoutRow): number | null {
  const kcal = w.estimated_calories_kcal;
  return kcal != null && kcal > 0 ? Math.round(kcal) : null;
}



/** Unified today activity list: logged + WHOOP + Strava, never duplicated. */

export function buildTodayActivities(input: BuildTodayActivitiesInput): TodayActivity[] {

  const activities: TodayActivity[] = [];

  const matchedStrava = new Set<number>();

  const matchedWhoop = new Set<number>();

  const date = input.date ?? new Date().toISOString().split('T')[0];



  for (let i = 0; i < input.loggedWorkouts.length; i++) {

    const w = input.loggedWorkouts[i];

    const logged = loggedMatchPayload(w);



    if (isLoggedStrengthRow(w)) {

      let whoopIdx = w.whoop_link_json
        ? findWhoopIndexByLink(w.whoop_link_json, input.whoopWorkouts, matchedWhoop)
        : -1;
      if (whoopIdx < 0) {
        whoopIdx = findWhoopIndexForLoggedStrength(logged, input.whoopWorkouts, matchedWhoop);
      }

      const whoop =
        whoopIdx >= 0
          ? input.whoopWorkouts[whoopIdx]
          : w.whoop_link_json
            ? whoopLinkToDetail(w.whoop_link_json)
            : null;

      if (whoop) {
        if (whoopIdx >= 0) matchedWhoop.add(whoopIdx);
        else if (w.whoop_link_json) markWhoopIndexByLink(w.whoop_link_json, input.whoopWorkouts, matchedWhoop);

        activities.push({

          id: `merged-lift-${i}-${whoopIdx >= 0 ? whoopIdx : 'link'}`,

          kind: 'strength',

          sources: ['logged', 'whoop'],

          title: w.workout_type,

          detail: formatMergedStrengthDetail(logged, whoop),

          meta: `${Math.round(Number(w.total_volume_kg))} kg · fatigue ${Number(w.fatigue_score)}/10 · ${activityMeta(whoop.durationMin, whoop.startTimeLocal) ?? ''}`.trim(),

          startTime: whoop.startTimeLocal ?? startTimeFromLogged(w.started_at),

          caloriesKcal: pickActivityCalories(whoop.calories, null) ?? manualBurnKcal(w),

        });

        continue;

      }



      const topMuscles = Object.entries(w.muscle_groups_json ?? {})

        .sort((a, b) => Number(b[1]) - Number(a[1]))

        .slice(0, 3)

        .map(([k]) => underscoreToSpace(k));



      activities.push({

        id: `logged-${i}`,

        kind: 'strength',

        sources: ['logged'],

        title: w.workout_type,

        detail: w.raw_input_text?.trim() || topMuscles.join(' · ') || 'Logged session',

        meta: `${Math.round(Number(w.total_volume_kg))} kg · fatigue ${Number(w.fatigue_score)}/10`,

        startTime: startTimeFromLogged(w.started_at),

        caloriesKcal: manualBurnKcal(w),

      });

      continue;

    }



    let whoopIdx = w.whoop_link_json
      ? findWhoopIndexByLink(w.whoop_link_json, input.whoopWorkouts, matchedWhoop)
      : -1;
    if (whoopIdx < 0) {
      whoopIdx = findWhoopIndexForLoggedCardio(logged, input.whoopWorkouts, matchedWhoop);
    }

    const stravaIdx = findStravaIndexForLogged(logged, input.stravaSessions, matchedStrava, date);



    if (whoopIdx >= 0) matchedWhoop.add(whoopIdx);
    else if (w.whoop_link_json) markWhoopIndexByLink(w.whoop_link_json, input.whoopWorkouts, matchedWhoop);

    if (stravaIdx >= 0) matchedStrava.add(stravaIdx);



    const whoop =
      whoopIdx >= 0
        ? input.whoopWorkouts[whoopIdx]
        : w.whoop_link_json
          ? whoopLinkToDetail(w.whoop_link_json)
          : null;

    const strava = stravaIdx >= 0 ? input.stravaSessions[stravaIdx] : null;

    const sources: TodayActivitySource[] = ['logged'];

    if (whoop) sources.push('whoop');

    if (strava) sources.push('strava');



    const duration = strava?.durationMin ?? whoop?.durationMin ?? loggedDuration(w);

    const startTime = strava?.startTimeLocal ?? whoop?.startTimeLocal ?? startTimeFromLogged(w.started_at);



    activities.push({

      id: `merged-cardio-${i}-w${whoopIdx}-s${stravaIdx}`,

      kind: 'cardio',

      sources,

      title: cardioActivityTitle(logged, strava, whoop),

      detail: formatMergedCardioDetail(logged, whoop, strava),

      meta:

        w.fatigue_score > 0

          ? `fatigue ${Number(w.fatigue_score)}/10 · ${activityMeta(duration, startTime) ?? ''}`.trim()

          : activityMeta(duration, startTime),

      startTime,

      caloriesKcal: pickActivityCalories(whoop?.calories, strava?.calories ?? null),

    });

  }



  for (let wi = 0; wi < input.whoopWorkouts.length; wi++) {

    if (matchedWhoop.has(wi)) continue;



    const whoop = input.whoopWorkouts[wi];

    const isStrengthOnly =
      isStrengthWhoopSport(whoop.type) && !isWhoopCardioSport(whoop.type);

    const matchIdx = isStrengthOnly
      ? -1
      : input.stravaSessions.findIndex(
          (s, si) => !matchedStrava.has(si) && sessionOverlapsWhoopWorkout(s, whoopToImported(whoop))
        );



    if (matchIdx >= 0) {

      matchedStrava.add(matchIdx);

      const session = input.stravaSessions[matchIdx];

      activities.push({

        id: `merged-${session.stravaId ?? matchIdx}-${wi}`,

        kind: 'cardio',

        sources: ['whoop', 'strava'],

        title: session.name?.trim() || formatTitle(session.sport),

        detail: mergeCardioDetail(session, whoop),

        meta: activityMeta(session.durationMin, session.startTimeLocal ?? whoop.startTimeLocal),

        startTime: session.startTimeLocal ?? whoop.startTimeLocal,

        caloriesKcal: pickActivityCalories(whoop.calories, session.calories),

      });

      continue;

    }



    const kind =

      isStrengthWhoopSport(whoop.type) && !isWhoopCardioSport(whoop.type) ? 'strength' : 'cardio';



    activities.push({

      id: `whoop-${wi}`,

      kind,

      sources: ['whoop'],

      title: formatTitle(whoop.type),

      detail:

        kind === 'strength'

          ? `${formatWhoopWorkoutLine(whoop)}. Add sets/reps/RPE in Training or Coach`

          : `${formatWhoopWorkoutLine(whoop)}. Add how it felt in Training or Coach`,

      meta: activityMeta(whoop.durationMin, whoop.startTimeLocal),

      startTime: whoop.startTimeLocal,

      caloriesKcal: pickActivityCalories(whoop.calories, null),

    });

  }



  for (let si = 0; si < input.stravaSessions.length; si++) {

    if (matchedStrava.has(si)) continue;

    const session = input.stravaSessions[si];

    const kind = isStrengthStravaSport(session.sport) ? 'strength' : 'cardio';

    activities.push({

      id: `strava-${session.stravaId ?? si}`,

      kind,

      sources: ['strava'],

      title: session.name?.trim() || formatTitle(session.sport),

      detail: formatCardioSummary(session),

      meta: activityMeta(session.durationMin, session.startTimeLocal ?? null),

      startTime: session.startTimeLocal ?? null,

      caloriesKcal: pickActivityCalories(null, session.calories),

    });

  }



  const logged = activities.filter(

    (a) => a.sources.includes('logged') || a.id.startsWith('merged-lift-') || a.id.startsWith('merged-cardio-')

  );

  const wearable = activities

    .filter((a) => !logged.includes(a))

    .sort((a, b) => sortKey(a.startTime).localeCompare(sortKey(b.startTime)));



  return [...logged, ...wearable];

}



export function parseMergedCardioIdFromActivityId(id: string) {
  return parseMergedCardioId(id);
}


