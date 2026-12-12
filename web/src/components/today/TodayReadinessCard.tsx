import { Link } from 'react-router-dom';
import type { TodayResponse } from '../../lib/api';
import { formatDecimal, toNum } from '../../lib/format';
import { asleepHoursFromStages, hasUsableSleepStages, type SleepStages } from '../../lib/whoop-sleep';
import { Panel } from '../ui/Panel';
import { WhoopWeekChart } from './WhoopWeekChart';
import { SleepStagesBar } from './SleepStagesBar';
import { TodayOverviewDetails } from './TodayOverviewDetails';
import { TodaySyncBanner } from './TodaySyncBanner';

export function TodayReadinessCard({
  data,
  strainMax,
  activeWhoopDay,
  onSelectWhoopDay,
  selectedSleepStages,
  showSleepEmpty,
  sleepDateLabel,
  syncing = false,
}: {
  data: TodayResponse;
  strainMax: number;
  activeWhoopDay: string;
  onSelectWhoopDay: (date: string) => void;
  selectedSleepStages: SleepStages | null;
  showSleepEmpty: boolean;
  sleepDateLabel: string;
  syncing?: boolean;
}) {
  const { readiness, wearable, weight } = data;
  const recovery = toNum(readiness.whoopRecoveryPct ?? wearable.recoveryScore);
  const trendSleep = wearable.trend?.find(({ date }) => date === data.date)?.sleepStages;
  const todaySleep = hasUsableSleepStages(trendSleep) ? trendSleep : data.whoopDetail?.sleepStages;
  const sleepHours = toNum(readiness.sleepHours ?? wearable.sleepHours) ??
    (hasUsableSleepStages(todaySleep) ? asleepHoursFromStages(todaySleep) : null);
  const energy = toNum(readiness.manualEnergy);
  const sleepScore = toNum(readiness.whoopSleepScore ?? wearable.sleepScore);
  const hrv = toNum(readiness.hrvMs ?? wearable.hrvMs);
  const restingHr = toNum(readiness.restingHr ?? wearable.restingHr);
  const hasTrend = (wearable.trend?.length ?? 0) > 1;
  const hasVitals = sleepScore != null || hrv != null || restingHr != null;
  const hasWhoopDetails = wearable.whoopConnected &&
    (hasVitals || hasTrend || selectedSleepStages != null || readiness.hrvVsBaselinePct != null);

  return (
    <Panel title="Readiness" headingLevel={3} accent="recovery" className="tod-tri-panel tod-tri-readiness"
      action={wearable.whoopConnected ? undefined : '/settings'} actionLabel="Connect WHOOP">
      <dl className="tod-overview-stats">
        <OverviewStat label="Recovery" value={recovery} unit="%" />
        <OverviewStat label="Sleep logged" value={sleepHours} unit=" h" />
        {energy != null && <OverviewStat label="Energy" value={energy} unit="/10" />}
      </dl>
      {!wearable.whoopConnected ? (
        <p className="tod-overview-message">Connect WHOOP to see recovery and sleep trends.</p>
      ) : syncing && recovery == null ? (
        <TodaySyncBanner label="Syncing WHOOP metrics…" />
      ) : recovery == null && !hasVitals ? (
        <p className="tod-overview-message">Waiting for today’s WHOOP readings.</p>
      ) : null}

      {hasWhoopDetails && (
        <TodayOverviewDetails label="WHOOP trends and vitals">
          <div className="tod-vitals-row">
            <VitalPill label="Sleep score" value={sleepScore} unit="%" />
            <VitalPill label="HRV" value={hrv} unit="ms" />
            <VitalPill label="Resting HR" value={restingHr} unit="bpm" />
          </div>
          {readiness.hrvVsBaselinePct != null && (
            <p className="tod-sleep-empty">
              HRV {readiness.hrvVsBaselinePct > 0 ? '+' : ''}{readiness.hrvVsBaselinePct}% vs baseline
            </p>
          )}
          {hasTrend && wearable.trend && (
            <WhoopWeekChart
              trend={wearable.trend}
              maxRecovery={data.whoopScales.recoveryMax}
              strainMax={strainMax}
              selectedDate={activeWhoopDay}
              onSelectDate={onSelectWhoopDay}
            />
          )}
          {selectedSleepStages ? (
            <SleepStagesBar stages={selectedSleepStages} dateLabel={sleepDateLabel} />
          ) : showSleepEmpty ? (
            <p className="tod-sleep-empty">No WHOOP sleep data for {sleepDateLabel}.</p>
          ) : null}
        </TodayOverviewDetails>
      )}

      {weight.latestKg != null && (
        <Link to="/progress" className="tod-panel-foot-link">
          Latest weigh-in {formatDecimal(weight.latestKg)} kg
          {weight.trendKgPerWeek != null && (
            <> · {weight.trendKgPerWeek > 0 ? '+' : ''}{formatDecimal(weight.trendKgPerWeek)} kg/wk</>
          )}
          {' '}<span aria-hidden>→</span>
        </Link>
      )}
    </Panel>
  );
}

function OverviewStat({ label, value, unit }: { label: string; value: number | null; unit: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value == null ? '—' : <>{formatDecimal(value)}<small>{unit}</small></>}</dd>
    </div>
  );
}

function VitalPill({ label, value, unit }: { label: string; value: number | null; unit: string }) {
  return (
    <div className="tod-vital-pill">
      <span className="tod-vital-label">{label}</span>
      <span className="tod-vital-value">
        {formatDecimal(value, '—')}
        {value != null && <small>{unit}</small>}
      </span>
    </div>
  );
}
