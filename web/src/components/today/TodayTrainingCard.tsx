import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { HrZonesBucketSummary, TodayActivity, TodayResponse, TrainingActivityDetail } from '../../lib/api';
import { formatStrain, toNum } from '../../lib/format';
import { IconActivity, IconLift, IconRun } from '../Icons';
import { Panel } from '../ui/Panel';
import { ActivityRow } from '../training/ActivityRow';
import { formatActivityTime } from '../training/utils';
import { TodayOverviewDetails } from './TodayOverviewDetails';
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
  const strain = toNum(load.strainToday);
  const averageStrain = toNum(load.strain7dAvg);
  const sessionCount = training.todayActivities.length;
  const hasWearables = whoopConnected || stravaConnected;
  const syncingSessions = syncing && hasWearables && sessionCount === 0;
  const hasLoadDetails = hasWearables || averageStrain != null || load.activeCalories != null ||
    load.weeklyCardioMinutes > 0 || load.weeklyRunKm > 0 || load.weeklyRideKm > 0;

  return (
    <Panel title="Training" headingLevel={3} action="/workout#log-workout" actionLabel="Log workout"
      accent="strain" className="tod-tri-panel tod-tri-training">
      <dl className="tod-overview-stats">
        <div>
          <dt>Sessions today</dt>
          <dd>{sessionCount}</dd>
        </div>
        {(whoopConnected || strain != null) && (
          <div>
            <dt>Today’s strain</dt>
            <dd>{strain == null ? '—' : <>{formatStrain(strain)} <small>/ {strainMax}</small></>}</dd>
          </div>
        )}
      </dl>
      <div className="tod-train-plan">
        <span className="tod-train-plan-label">Today’s plan</span>
        <p className="tod-train-plan-text">{workoutRecommendation}</p>
      </div>

      {sessionCount > 0 ? (
        <TodayOverviewDetails label={`View ${sessionCount} ${sessionCount === 1 ? 'session' : 'sessions'}`}>
          <ActivitySection activities={training.todayActivities} detailed={training.todayActivitiesDetailed} />
        </TodayOverviewDetails>
      ) : syncingSessions ? (
        <TodaySyncBanner label="Syncing activity…" />
      ) : <p className="tod-overview-message">No sessions logged yet today.</p>}

      {hasLoadDetails && (
        <TodayOverviewDetails label="Weekly load and heart-rate zones">
          <div className="tod-panel-hero-metrics tod-panel-hero-metrics-training">
            <div className={`tod-panel-hero-metric tod-strain-tone-${strainToneKey(averageStrain, strainMax)}`}>
              <span className="tod-panel-hero-label">7-day average strain</span>
              <span className="tod-panel-hero-value">
                {averageStrain == null ? '—' : formatStrain(averageStrain)}
              </span>
              <span className="tod-panel-hero-unit">
                {averageStrain != null ? `/ ${strainMax}` : whoopConnected ? '' : 'Connect WHOOP'}
              </span>
            </div>
            <HrZonesHeroMetric zones={load.hrZones} whoopConnected={whoopConnected} />
          </div>

          <div className="tod-macro-chips">
            {load.weeklyCardioMinutes > 0 && (
              <span className="tod-macro-chip">
                Cardio <strong>{load.weeklyCardioMinutes.toLocaleString()} min</strong>
                {load.weeklyCardioGoalMinutes > 0 && (
                  <span className="tod-macro-chip-sub">
                    {cardioBaselineDelta(load.weeklyCardioMinutes, load.weeklyCardioGoalMinutes)}
                  </span>
                )}
              </span>
            )}
            {load.weeklyRunKm > 0 && <span className="tod-macro-chip">Run <strong>{load.weeklyRunKm} km</strong></span>}
            {load.weeklyRideKm > 0 && <span className="tod-macro-chip">Ride <strong>{load.weeklyRideKm} km</strong></span>}
            {load.activeCalories != null && (
              <span className="tod-macro-chip">Active <strong>{Math.round(load.activeCalories)}</strong> kcal</span>
            )}
            {load.activeCalorieReference != null && (
              <span className="tod-macro-chip tod-macro-chip-muted">vs ~{Math.round(load.activeCalorieReference)} expected</span>
            )}
          </div>
        </TodayOverviewDetails>
      )}

      <div className="tod-overview-links">
        <Link to="/workout/history" className="tod-panel-foot-link">Training history <span aria-hidden>→</span></Link>
        {hasWearables && <Link to="/running" className="tod-panel-foot-link">Running dashboard <span aria-hidden>→</span></Link>}
      </div>
    </Panel>
  );
}

function ActivitySection({
  activities,
  detailed,
}: {
  activities: TodayActivity[];
  detailed?: TrainingActivityDetail[];
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggleExpanded = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (detailed && detailed.length > 0) {
    return (
      <section className="tod-train-section tod-train-section-detailed">
        <ul className="trn-feed-list">
          {detailed.map((activity, index) => (
            <ActivityRow
              key={activity.id}
              activity={activity}
              expanded={expanded.has(activity.id)}
              onToggle={() => toggleExpanded(activity.id)}
              index={index}
            />
          ))}
        </ul>
      </section>
    );
  }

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



function cardioBaselineDelta(current: number, baseline: number): string {
  const delta = current - baseline;
  if (Math.abs(delta) < 5) return `· ~${baseline} baseline`;
  if (delta > 0) return `· +${delta.toLocaleString()} vs ${baseline} baseline`;
  return `· ${Math.abs(delta).toLocaleString()} below ${baseline} baseline`;
}

function HrZonesHeroMetric({
  zones,
  whoopConnected,
}: {
  zones: TodayResponse['load']['hrZones'];
  whoopConnected: boolean;
}) {
  const hasData = Boolean(zones.today || zones.week);
  const tone = hrZonesTone(zones);

  return (
    <div className={`tod-panel-hero-metric tod-hr-zones-metric tod-hard-tone-${tone}`}>
      <span className="tod-panel-hero-label">HR zones</span>

      {!hasData ? (
        <>
          <span className="tod-hr-zones-empty-value">-</span>
          <span className="tod-panel-hero-sub">
            {whoopConnected ? 'Re-sync WHOOP workouts for zones' : 'Connect WHOOP'}
          </span>
        </>
      ) : (
        <>
          <div className="tod-hr-zones-periods">
            <HrZonePeriodRow label="Today" bucket={zones.today} />
            <HrZonePeriodRow label="Week" bucket={zones.week} />
          </div>
          <div className="tod-hr-zones-legend" aria-hidden>
            <span className="tod-hr-zones-legend-item">
              <span className="tod-hr-dot tod-hr-dot-easy" />
              Z1–3
            </span>
            <span className="tod-hr-zones-legend-item">
              <span className="tod-hr-dot tod-hr-dot-hard" />
              Z4–5
            </span>
          </div>
          <span className="tod-panel-hero-sub">WHOOP workouts</span>
        </>
      )}
    </div>
  );
}

function HrZonePeriodRow({
  label,
  bucket,
}: {
  label: string;
  bucket: HrZonesBucketSummary | null;
}) {
  const easy = bucket?.zone1to3Min ?? 0;
  const hard = bucket?.zone4to5Min ?? 0;
  const total = easy + hard;

  return (
    <div className="tod-hr-zone-row">
      <span className="tod-hr-zone-row-label">{label}</span>
      {total > 0 ? (
        <div className="tod-hr-zone-row-body">
          <div
            className="tod-hr-zone-stack"
            role="img"
            aria-label={`${label}: ${easy} minutes easy, ${hard} minutes hard`}
          >
            <span className="tod-hr-zone-stack-easy" style={{ flexGrow: easy }} />
            <span className="tod-hr-zone-stack-hard" style={{ flexGrow: hard }} />
          </div>
          <div className="tod-hr-zone-nums">
            <span className="tod-hr-zone-num tod-hr-zone-num-easy">{formatZoneMin(easy)}</span>
            <span className="tod-hr-zone-num tod-hr-zone-num-hard">{formatZoneMin(hard)}</span>
          </div>
        </div>
      ) : (
        <span className="tod-hr-zone-row-na">-</span>
      )}
    </div>
  );
}

function formatZoneMin(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function hrZonesTone(zones: TodayResponse['load']['hrZones']): string {
  const today = zones.today;
  const week = zones.week;
  if (!today && !week) return 'na';
  const hardMin = (today?.zone4to5Min ?? 0) + (week?.zone4to5Min ?? 0) / 7;
  if (hardMin >= 30) return 'high';
  if (hardMin >= 12) return 'mid';
  return 'low';
}
