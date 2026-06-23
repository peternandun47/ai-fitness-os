import { Link } from 'react-router-dom';
import type { TrainingHistoryDay } from '../../lib/api';

export function HistoryHeatStrip({ days }: { days: TrainingHistoryDay[] }) {
  const visible = [...days].reverse();
  const maxStrain = Math.max(...visible.map((d) => d.strain ?? 0), 1);

  return (
    <div className="trn-heat-strip-wrap">
      <div className="trn-heat-strip" role="list" aria-label="Activity intensity by day">
        {visible.map((day) => {
          const intensity =
            day.strain != null
              ? day.strain / maxStrain
              : day.activityCount > 0
                ? Math.min(1, day.activityCount / 3)
                : 0;
          const level = intensity === 0 ? 0 : intensity < 0.33 ? 1 : intensity < 0.66 ? 2 : 3;
          const label = new Date(day.date + 'T12:00:00').toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
          });

          return (
            <Link
              key={day.date}
              to={`/workout?date=${day.date}`}
              className={`trn-heat-cell trn-heat-${level}`}
              role="listitem"
              title={`${label}${day.strain != null ? ` · strain ${day.strain.toFixed(1)}` : ''}`}
              aria-label={`${label}, ${day.activityCount} activities`}
            />
          );
        })}
      </div>
    </div>
  );
}
