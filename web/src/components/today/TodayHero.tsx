import type { ComponentType } from 'react';
import { Link } from 'react-router-dom';
import type { TodayResponse } from '../../lib/api';
import { toNum } from '../../lib/format';
import { IconChat, IconFood, IconProgress, IconRecovery, IconWorkout } from '../Icons';

const VERDICTS: Record<string, string> = {
  push: 'Ready to push',
  allowed: 'Ready to train',
  cap: 'Cap the intensity',
  recover: 'Prioritize recovery',
  avoid: 'Prioritize recovery',
};

function SnapshotMetric({
  label, value, unit, detail, ratio, color, Icon,
}: {
  label: string;
  value: number | null;
  unit: string;
  detail: string;
  ratio: number | null;
  color: string;
  Icon: ComponentType;
}) {
  return (
    <div className="daily-metric" style={{ color }}>
      <div className="daily-metric-label"><Icon />{label}</div>
      <div className="daily-metric-value">
        {value == null ? '—' : value.toLocaleString(undefined, { maximumFractionDigits: 1 })}
        {value != null && unit && <span>{unit}</span>}
      </div>
      <div className="daily-metric-track" aria-hidden>
        {ratio != null && (
          <span style={{ width: Math.min(100, Math.max(0, ratio * 100)) + '%' }} />
        )}
      </div>
      <p>{detail}</p>
    </div>
  );
}

export function TodayHero({ data, syncing }: { data: TodayResponse; syncing: boolean }) {
  const { nutrition, readiness, load, wearable, whoopScales } = data;
  const recovery = toNum(readiness.whoopRecoveryPct ?? wearable.recoveryScore);
  const strain = toNum(load.strainToday ?? wearable.strainScore);
  const strainMax = whoopScales.strainMax;
  const unavailable = !wearable.whoopConnected ? 'WHOOP not connected'
    : syncing ? 'Checking WHOOP…' : 'No reading today';
  const recoveryTone = data.recoveryBand === 'poor' ? '#ffc092'
    : data.recoveryBand === 'moderate' ? '#ffe19c' : '#c6f880';
  const caloriesOver = Math.max(0, nutrition.caloriesEaten - nutrition.caloriesTarget);

  return (
    <section className="daily-hero" aria-labelledby="daily-plan-title">
      <div className="daily-hero-copy">
        <div className="daily-hero-kicker"><IconRecovery />Daily plan</div>
        <h2 id="daily-plan-title">{VERDICTS[data.verdict] ?? 'Your plan for today'}</h2>
        <p>{data.coachBrief?.heroSummary ?? data.coachBrief?.headline ?? data.headline}</p>
        <Link className="daily-coach-button" to="/chat">
          <IconChat /> Ask Coach <span aria-hidden>↗</span>
        </Link>
      </div>
      <div className="daily-metric-grid" aria-label="Today's key metrics">
        <SnapshotMetric
          Icon={IconFood} color="#ffd292" label={caloriesOver > 0 ? 'Calories over' : 'Calories left'}
          value={caloriesOver || nutrition.caloriesRemaining} unit="kcal"
          ratio={nutrition.caloriesTarget > 0 ? nutrition.caloriesEaten / nutrition.caloriesTarget : null}
          detail={`${nutrition.caloriesEaten.toLocaleString()} of ${nutrition.caloriesTarget.toLocaleString()} kcal logged`}
        />
        <SnapshotMetric
          Icon={IconWorkout} color="#d5c5ff" label="Protein left"
          value={nutrition.proteinRemaining} unit="g"
          ratio={nutrition.proteinTarget > 0 ? nutrition.proteinEaten / nutrition.proteinTarget : null}
          detail={`${nutrition.proteinEaten} of ${nutrition.proteinTarget} g logged`}
        />
        <SnapshotMetric
          Icon={IconRecovery} color={recoveryTone} label="Recovery"
          value={recovery} unit="%" ratio={recovery == null ? null : recovery / 100}
          detail={recovery == null ? unavailable : 'WHOOP recovery score'}
        />
        <SnapshotMetric
          Icon={IconProgress} color="#a9e6ff" label="Strain"
          value={strain} unit="" ratio={strain != null && strainMax > 0 ? strain / strainMax : null}
          detail={strain == null ? unavailable : `On a ${strainMax}-point scale`}
        />
      </div>
    </section>
  );
}
