import type { TrainingDayResponse } from '../../lib/api';
import { LoadHero, LoadStatGrid, StatTile } from './LoadHero';

export function TrainingDayStrip({
  data,
  isToday,
}: {
  data: TrainingDayResponse;
  isToday: boolean;
}) {
  const heroTone = data.summary.activityCount === 0 ? 'rest' : data.dayType === 'leg' ? 'leg' : 'active';
  const headline =
    data.summary.activityCount > 0
      ? `${isToday ? 'Today' : 'This day'} · ${data.summary.activityCount} session${data.summary.activityCount === 1 ? '' : 's'} · ${data.summary.totalVolumeKg.toLocaleString()} kg`
      : isToday
        ? 'No sessions logged today yet'
        : 'Rest day — no logged sessions';

  return (
    <LoadHero
      tone={heroTone}
      date={data.date}
      isToday={isToday}
      showDateRail={false}
      compact
      recovery={data.load.recovery}
      strain={data.load.strain}
      headline={headline}
      stats={
        <LoadStatGrid>
          <StatTile label="Volume" value={data.summary.totalVolumeKg.toLocaleString()} unit="kg" />
          <StatTile label="Cardio" value={String(data.summary.cardioMinutes)} unit="min" />
          {data.load.activeCalories != null ? (
            <StatTile label="Burn" value={String(Math.round(data.load.activeCalories))} unit="kcal" />
          ) : (
            <StatTile
              label="Fatigue"
              value={data.summary.avgFatigue != null ? String(data.summary.avgFatigue) : '—'}
              unit="/10"
            />
          )}
        </LoadStatGrid>
      }
    />
  );
}
