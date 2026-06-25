import { Link } from 'react-router-dom';
import type { TodayResponse } from '../../lib/api';
import { formatStrain } from '../../lib/format';
import { formatDayType } from '../training/utils';
import { IconChat, IconFood, IconWorkout } from '../Icons';

export function TodayHeader({
  data,
  syncLabel,
  strainMax,
  syncing = false,
}: {
  data: TodayResponse;
  syncLabel: string | null;
  strainMax: number;
  syncing?: boolean;
}) {
  const recoveryPct = data.readiness.whoopRecoveryPct;
  const strain = data.load.strainToday;
  const recoveryTone = recoveryToneKey(data.recoveryBand);
  const strainTone = strainToneKey(strain, strainMax);

  const recoveryLabel =
    recoveryPct != null
      ? `${Math.round(recoveryPct)}% recovery`
      : `${capitalize(data.recoveryBand)} recovery`;

  return (
    <header className="tod-header">
      <div className="tod-header-main">
        <h1 className="tod-header-greeting">{data.greeting}</h1>
        <p className="tod-header-date">{formatHeaderDate(data.date)}</p>

        <div className="tod-header-context" aria-label="Today's context">
          <span className={`tod-ctx-item${data.dayType === 'leg' ? ' tod-ctx-leg' : ''}`}>
            {formatDayType(data.dayType)}
          </span>
          <span className={`tod-ctx-item tod-ctx-recovery-${recoveryTone}`}>{recoveryLabel}</span>
          {strain != null && (
            <span className={`tod-ctx-item tod-ctx-strain-${strainTone}`}>
              {formatStrain(strain)} strain
            </span>
          )}
        </div>

        {(syncing || syncLabel) && data.wearable.whoopConnected && (
          <p className="tod-header-sync">
            <span className="tod-sync-pulse" aria-hidden />
            {syncing ? 'Syncing WHOOP…' : `WHOOP synced ${syncLabel}`}
          </p>
        )}
      </div>

      <div className="tod-header-actions">
        <Link to="/food" className="tod-quick-action">
          <IconFood />
          <span>Log food</span>
        </Link>
        <Link to="/workout" className="tod-quick-action">
          <IconWorkout />
          <span>Log workout</span>
        </Link>
        <Link to="/chat" className="tod-quick-action tod-quick-action-primary">
          <IconChat />
          <span>Coach</span>
        </Link>
      </div>
    </header>
  );
}

function formatHeaderDate(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

function capitalize(value: string) {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function recoveryToneKey(band: string): 'good' | 'moderate' | 'poor' | 'neutral' {
  if (band === 'good') return 'good';
  if (band === 'moderate') return 'moderate';
  if (band === 'poor') return 'poor';
  return 'neutral';
}

function strainToneKey(strain: unknown, max: number): 'low' | 'moderate' | 'high' | 'neutral' {
  const n = typeof strain === 'number' ? strain : Number(strain);
  if (!Number.isFinite(n)) return 'neutral';
  const ratio = n / max;
  if (ratio >= 0.85) return 'high';
  if (ratio >= 0.55) return 'moderate';
  return 'low';
}
