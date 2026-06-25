import { Link } from 'react-router-dom';
import type { TodayResponse } from '../../lib/api';
import { formatDecimal, formatStrain, toNum } from '../../lib/format';
import type { SleepStages } from '../../lib/whoop-sleep';
import { Panel } from '../ui/Panel';
import { WhoopWeekChart } from './WhoopWeekChart';
import { SleepStagesBar } from './SleepStagesBar';
import { TodaySyncBanner } from './TodaySyncBanner';

export function TodayReadinessCard({
  data,
  strainMax,
  activeWhoopDay,
  onSelectWhoopDay,
  selectedSleepStages,
  showSleepEmpty,
  sleepDateLabel,
  footerSleepHours,
  syncing = false,
}: {
  data: TodayResponse;
  strainMax: number;
  activeWhoopDay: string;
  onSelectWhoopDay: (date: string) => void;
  selectedSleepStages: SleepStages | null;
  showSleepEmpty: boolean;
  sleepDateLabel: string;
  footerSleepHours: number | null;
  syncing?: boolean;
}) {
  const recovery = data.wearable.recoveryScore ?? data.readiness.whoopRecoveryPct;
  const strain = data.load.strainToday ?? data.wearable.strainScore;
  const recoveryN = toNum(recovery);
  const strainN = toNum(strain);
  const whoopSyncing = syncing && data.wearable.whoopConnected && recoveryN == null && strainN == null;

  if (!data.wearable.whoopConnected) {
    return (
      <Panel title="Readiness" accent="recovery" className="tod-tri-panel tod-tri-readiness">
        <div className="tod-panel-empty">
          <p>Connect WHOOP for recovery, sleep, HRV, and strain trends.</p>
          <Link to="/settings" className="ui-inline-link ui-empty-cta">
            Connect in settings →
          </Link>
        </div>
      </Panel>
    );
  }

  return (
    <Panel title="Readiness" accent="recovery" className="tod-tri-panel tod-tri-readiness">
      {whoopSyncing ? <TodaySyncBanner label="Syncing WHOOP metrics…" /> : null}
      <div className={`tod-panel-hero-metrics tod-panel-hero-metrics-rec${whoopSyncing ? ' tod-panel-metrics-syncing' : ''}`}>
        <div className={`tod-panel-hero-metric tod-rec-tone-${recoveryToneKey(recoveryN)}`}>
          <span className="tod-panel-hero-label">Recovery</span>
          <span className="tod-panel-hero-value">{recoveryN != null ? recoveryN : '-'}</span>
          <span className="tod-panel-hero-unit">{recoveryN != null ? '%' : ''}</span>
          {data.readiness.hrvVsBaselinePct != null && (
            <span className="tod-panel-hero-sub">
              HRV {data.readiness.hrvVsBaselinePct > 0 ? '+' : ''}
              {data.readiness.hrvVsBaselinePct}% vs baseline
            </span>
          )}
        </div>
        <div className={`tod-panel-hero-metric tod-strain-tone-${strainToneKey(strainN, strainMax)}`}>
          <span className="tod-panel-hero-label">Strain</span>
          <span className="tod-panel-hero-value">{strainN != null ? formatStrain(strainN) : '-'}</span>
          <span className="tod-panel-hero-unit">{strainN != null ? `/ ${strainMax}` : ''}</span>
          {data.load.strain7dAvg != null && (
            <span className="tod-panel-hero-sub">7d avg {formatStrain(data.load.strain7dAvg)}</span>
          )}
        </div>
      </div>

      <div className="tod-vitals-row">
        <VitalPill label="Sleep" value={formatDecimal(data.wearable.sleepScore)} unit="%" />
        <VitalPill label="HRV" value={formatDecimal(data.wearable.hrvMs)} unit="ms" />
        <VitalPill label="Resting HR" value={formatDecimal(data.wearable.restingHr)} unit="bpm" />
      </div>

      {data.wearable.trend && data.wearable.trend.length > 1 && (
        <WhoopWeekChart
          trend={data.wearable.trend}
          maxRecovery={data.whoopScales.recoveryMax}
          strainMax={strainMax}
          selectedDate={activeWhoopDay}
          onSelectDate={onSelectWhoopDay}
        />
      )}

      {selectedSleepStages ? (
        <SleepStagesBar stages={selectedSleepStages} dateLabel={sleepDateLabel} />
      ) : showSleepEmpty ? (
        <p className="tod-sleep-empty">No WHOOP sleep data for {sleepDateLabel}</p>
      ) : null}

      {(footerSleepHours != null ||
        data.readiness.manualEnergy != null ||
        data.weight.latestKg != null) && (
        <div className="tod-readiness-foot">
          {footerSleepHours != null && (
            <span className="tod-foot-chip">
              Sleep {footerSleepHours}h
              {activeWhoopDay !== data.date ? ` · ${sleepDateLabel}` : ''}
            </span>
          )}
          {data.readiness.manualEnergy != null && (
            <span className="tod-foot-chip">Energy {data.readiness.manualEnergy}/10</span>
          )}
          {data.weight.latestKg != null && (
            <span className="tod-foot-chip">
              {data.weight.latestKg} kg
              {data.weight.trendKgPerWeek != null && (
                <> · {data.weight.trendKgPerWeek > 0 ? '+' : ''}{data.weight.trendKgPerWeek}/wk</>
              )}
            </span>
          )}
        </div>
      )}
    </Panel>
  );
}

function VitalPill({ label, value, unit }: { label: string; value: string; unit?: string }) {
  const empty = value === '-' || value === 'n/a';
  return (
    <div className="tod-vital-pill">
      <span className="tod-vital-label">{label}</span>
      <span className="tod-vital-value">
        {empty ? '-' : value}
        {!empty && unit && <small>{unit}</small>}
      </span>
    </div>
  );
}

function recoveryToneKey(n: number | null): string {
  if (n == null) return 'na';
  if (n >= 67) return 'good';
  if (n < 34) return 'low';
  return 'mid';
}

function strainToneKey(n: number | null, max: number): string {
  if (n == null) return 'na';
  const ratio = n / max;
  if (ratio >= 0.85) return 'high';
  if (ratio >= 0.55) return 'mid';
  return 'low';
}
