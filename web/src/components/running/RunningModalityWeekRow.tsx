import type { RunningWeekModalities } from '../../lib/api';
import { formatPace } from '../training/utils';

function formatMin(min: number): string {
  if (min <= 0) return '-';
  if (min >= 60) return `${Math.floor(min / 60)}h ${min % 60}m`;
  return `${min} min`;
}

export function RunningModalityWeekRow({
  label,
  modalities,
}: {
  label: string;
  modalities: RunningWeekModalities;
}) {
  const hasWalk = modalities.walk.sessions > 0;
  const hasRun = modalities.run.sessions > 0;
  if (!hasRun && !hasWalk) return null;

  return (
    <div className="run-modality-week">
      <span className="run-modality-week-label">{label}</span>
      <div className="run-modality-cols">
        {hasRun && (
          <ModalityCard
            kind="run"
            title="Run"
            sessions={modalities.run.sessions}
            distanceKm={modalities.run.distanceKm}
            movingMin={modalities.run.movingMin}
            pace={modalities.run.avgPaceMinPerKm}
          />
        )}
        {hasWalk && (
          <ModalityCard
            kind="walk"
            title="Walk"
            sessions={modalities.walk.sessions}
            distanceKm={modalities.walk.distanceKm}
            movingMin={modalities.walk.movingMin}
            pace={modalities.walk.avgPaceMinPerKm}
          />
        )}
      </div>
    </div>
  );
}

function ModalityCard({
  kind,
  title,
  sessions,
  distanceKm,
  movingMin,
  pace,
}: {
  kind: 'run' | 'walk';
  title: string;
  sessions: number;
  distanceKm: number;
  movingMin: number;
  pace: number | null;
}) {
  return (
    <div className={`run-modality-card run-modality-card-${kind}`}>
      <span className="run-modality-card-title">
        {title}
        <small>{sessions}×</small>
      </span>
      <div className="run-modality-stats">
        <span>
          <em>Distance</em>
          {distanceKm > 0 ? `${distanceKm} km` : '-'}
        </span>
        <span>
          <em>Time</em>
          {formatMin(movingMin)}
        </span>
        <span>
          <em>Pace</em>
          {pace != null ? formatPace(pace) : '-'}
        </span>
      </div>
    </div>
  );
}
