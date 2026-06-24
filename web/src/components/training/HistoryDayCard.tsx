import { Link } from 'react-router-dom';
import type { TrainingHistoryDay } from '../../lib/api';
import { formatDayLabel, formatDayNum, formatDayType, formatWeekday } from './utils';
import { MetaChip } from './PageHeader';

export function HistoryDayCard({ day }: { day: TrainingHistoryDay }) {
  const isRest = day.activityCount === 0;
  const loadPct = day.strain != null ? Math.min(100, (day.strain / 21) * 100) : 0;
  const recPct = day.recovery ?? 0;

  return (
    <li className={`trn-history-card${isRest ? ' trn-history-rest' : ''}`}>
      <Link to={`/workout?date=${day.date}`} className="trn-history-link">
        <div className="trn-history-date-col">
          <span className="trn-history-weekday">{formatWeekday(day.date)}</span>
          <span className="trn-history-daynum">{formatDayNum(day.date)}</span>
        </div>

        <div className="trn-history-body">
          <div className="trn-history-head">
            <span className="trn-history-title">{formatDayLabel(day.date)}</span>
            <MetaChip tone={day.dayType === 'leg' ? 'leg' : 'neutral'}>
              {formatDayType(day.dayType)}
            </MetaChip>
          </div>

          <p className="trn-history-preview">
            {day.previewTitles.length > 0
              ? day.previewTitles.join(' · ')
              : isRest
                ? 'Rest day'
                : `${day.activityCount} activities`}
          </p>

          {!isRest && (
            <div className="trn-history-stats">
              {day.totalVolumeKg > 0 && <span>{day.totalVolumeKg.toLocaleString()} kg</span>}
              {day.cardioMinutes > 0 && <span>{day.cardioMinutes} min</span>}
              {day.cardioDistanceKm > 0 && <span>{day.cardioDistanceKm} km</span>}
            </div>
          )}

          {(day.strain != null || day.recovery != null) && (
            <div className="trn-history-bars">
              {day.strain != null && (
                <div className="trn-bar-row">
                  <span>Strain</span>
                  <div className="trn-bar-track">
                    <div className="trn-bar-fill trn-bar-strain" style={{ width: `${loadPct}%` }} />
                  </div>
                  <span>{day.strain.toFixed(1)}</span>
                </div>
              )}
              {day.recovery != null && (
                <div className="trn-bar-row">
                  <span>Recovery</span>
                  <div className="trn-bar-track">
                    <div className="trn-bar-fill trn-bar-recovery" style={{ width: `${recPct}%` }} />
                  </div>
                  <span>{Math.round(day.recovery)}%</span>
                </div>
              )}
            </div>
          )}
        </div>

        <span className="trn-history-arrow" aria-hidden />
      </Link>
    </li>
  );
}
