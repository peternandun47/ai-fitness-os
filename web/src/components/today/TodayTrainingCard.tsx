import { Link } from 'react-router-dom';
import type { TodayActivity, TodayResponse } from '../../lib/api';

import { formatStrain, toNum } from '../../lib/format';

import { IconActivity, IconLift, IconRun } from '../Icons';

import { MacroBar } from '../MacroBar';

import { Panel } from '../ui/Panel';

import { formatActivityTime } from '../training/utils';

import { TodaySyncBanner } from './TodaySyncBanner';



export function TodayTrainingCard({

  training,

  load,

  workoutRecommendation,

  strainMax,

  whoopConnected,

  stravaConnected,

  syncing = false,

}: {

  training: TodayResponse['training'];

  load: TodayResponse['load'];

  workoutRecommendation: string;

  strainMax: number;

  whoopConnected: boolean;

  stravaConnected: boolean;

  syncing?: boolean;

}) {

  const strainN = toNum(load.strainToday);
  const stravaSyncing = syncing && stravaConnected && training.todayActivities.length === 0;

  const cardioRemaining = Math.max(0, load.weeklyCardioGoalMinutes - load.weeklyCardioMinutes);

  const cardioStatus =

    load.weeklyCardioGoalMinutes > 0 && load.weeklyCardioMinutes >= load.weeklyCardioGoalMinutes

      ? 'win'

      : 'neutral';



  const hasToday = training.todayActivities.length > 0;



  return (

    <Panel

      title="Training"

      action="/workout"

      actionLabel="Log session"

      accent="strain"

      className="tod-tri-panel tod-tri-training"

    >

      {stravaSyncing ? <TodaySyncBanner label="Syncing Strava activities…" /> : null}

      <div className="tod-panel-hero-metrics tod-panel-hero-metrics-training">

        <div className={`tod-panel-hero-metric tod-strain-tone-${strainToneKey(strainN, strainMax)}`}>

          <span className="tod-panel-hero-label">Strain today</span>

          <span className="tod-panel-hero-value">

            {strainN != null ? formatStrain(strainN) : '—'}

          </span>

          <span className="tod-panel-hero-unit">

            {strainN != null ? `/ ${strainMax}` : whoopConnected ? '' : 'Connect WHOOP'}

          </span>

          {load.strain7dAvg != null && (

            <span className="tod-panel-hero-sub">7d avg {formatStrain(load.strain7dAvg)}</span>

          )}

        </div>

        <div className={`tod-panel-hero-metric tod-hard-tone-${hardDaysTone(load.weeklyHardDays)}`}>

          <span className="tod-panel-hero-label">Hard days</span>

          <span className="tod-panel-hero-value">{load.weeklyHardDays}</span>

          <span className="tod-panel-hero-unit">/ 7</span>

          <span className="tod-panel-hero-sub">deduped load this week</span>

        </div>

      </div>



      <div className="tod-panel-bars">

        <MacroBar

          label="Cardio this week"

          current={load.weeklyCardioMinutes}

          target={load.weeklyCardioGoalMinutes}

          unit=" min"

          color="var(--metric-cardio)"

          remaining={cardioRemaining}

          status={cardioStatus}

          statusLabel={cardioStatus === 'win' ? 'Goal met' : undefined}

        />

      </div>



      <div className="tod-macro-chips">

        {load.weeklyRunKm > 0 && (

          <span className="tod-macro-chip">

            Run <strong>{load.weeklyRunKm} km</strong>

          </span>

        )}

        {load.weeklyRideKm > 0 && (

          <span className="tod-macro-chip">

            Ride <strong>{load.weeklyRideKm} km</strong>

          </span>

        )}

        {load.activeCalories != null && (

          <span className="tod-macro-chip">

            Active <strong>{Math.round(load.activeCalories)}</strong> kcal

          </span>

        )}

        {load.activeCalorieReference != null && (

          <span className="tod-macro-chip tod-macro-chip-muted">

            vs ~{Math.round(load.activeCalorieReference)} expected

          </span>

        )}

      </div>



      <div className="tod-train-plan">

        <span className="tod-train-plan-label">Today&apos;s plan</span>

        <p className="tod-train-plan-text">{workoutRecommendation}</p>

      </div>



      {hasToday ? (

        <div className="tod-train-feed">

          <ActivitySection activities={training.todayActivities} />

          <Link to="/workout/history" className="tod-panel-foot-link">

            Training history →

          </Link>

          {(whoopConnected || stravaConnected) && (

            <Link to="/running" className="tod-panel-foot-link">

              Running dashboard →

            </Link>

          )}

        </div>

      ) : (

        <div className="tod-panel-empty">

          <p>

            No sessions logged today.

            {whoopConnected || stravaConnected

              ? ' Your wearables are connected — sync if you trained today.'

              : ' Log a workout or connect WHOOP / Strava to auto-import.'}

          </p>

          <div className="tod-train-empty-actions">

            <Link to="/workout" className="ui-inline-link ui-empty-cta">

              Log session →

            </Link>

            {!whoopConnected && !stravaConnected && (

              <Link to="/settings" className="ui-inline-link">

                Connect wearables

              </Link>

            )}

          </div>

        </div>

      )}

    </Panel>

  );

}



function ActivitySection({ activities }: { activities: TodayActivity[] }) {

  return (

    <section className="tod-train-section">

      <ul className="tod-train-timeline">

        {activities.map((a) => (

          <TodayActivityRow key={a.id} activity={a} />

        ))}

      </ul>

    </section>

  );

}



function TodayActivityRow({ activity }: { activity: TodayActivity }) {

  const title = capitalize(activity.title);

  const timeLabel = formatActivityTime(activity.startTime);



  return (

    <li className={`tod-train-row tod-train-row-${activity.kind}`}>

      <time className="tod-train-row-time" dateTime={activityTimeDateTime(activity.startTime)}>

        {timeLabel ?? '·'}

      </time>

      <article className="tod-train-row-card">

        <div className={`tod-train-row-icon tod-train-row-icon-${activity.kind}`}>

          <ActivityKindIcon activity={activity} />

        </div>

        <div className="tod-train-row-body">

          <div className="tod-train-row-head">

            <strong className="tod-train-row-title">{title}</strong>

            {activity.sources.length > 0 && (

              <div className="tod-train-row-sources">

                {activity.sources.map((s) => (

                  <span key={s} className={`tod-source tod-source-${s}`}>

                    {s === 'logged' ? 'Logged' : s === 'whoop' ? 'WHOOP' : 'Strava'}

                  </span>

                ))}

              </div>

            )}

          </div>

          {activity.detail && <p className="tod-train-row-detail">{activity.detail}</p>}

          <div className="tod-train-row-foot">

            {activity.meta && <span className="tod-train-row-meta">{activity.meta}</span>}

            {activity.caloriesKcal != null && (

              <span className="tod-train-row-kcal">{Math.round(activity.caloriesKcal)} kcal</span>

            )}

          </div>

        </div>

      </article>

    </li>

  );

}



function ActivityKindIcon({ activity }: { activity: TodayActivity }) {

  if (activity.kind === 'strength') return <IconLift />;

  const sport = activity.title.toLowerCase();

  if (sport.includes('run') || sport.includes('jog')) return <IconRun />;

  return <IconActivity />;

}



function activityTimeDateTime(raw: string | null): string | undefined {
  return formatActivityTime(raw) ?? undefined;
}



function capitalize(s: string): string {

  if (!s) return s;

  return s.charAt(0).toUpperCase() + s.slice(1);

}



function strainToneKey(n: number | null, max: number): string {

  if (n == null) return 'na';

  const ratio = n / max;

  if (ratio >= 0.85) return 'high';

  if (ratio >= 0.55) return 'mid';

  return 'low';

}



function hardDaysTone(days: number): string {

  if (days >= 4) return 'high';

  if (days >= 2) return 'mid';

  return 'low';

}


