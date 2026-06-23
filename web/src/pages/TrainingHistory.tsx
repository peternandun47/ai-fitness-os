import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { HistoryDayCard } from '../components/training/HistoryDayCard';
import { HistoryHeatStrip } from '../components/training/HistoryHeatStrip';
import { HistoryCustomRange, HistoryRangeBar } from '../components/training/HistoryRangeBar';
import { LoadHero, LoadStatGrid, StatTile } from '../components/training/LoadHero';
import { TrainingSkeleton } from '../components/TrainingSkeleton';
import { addDays, formatDayLabel, todayIso } from '../components/training/utils';
import { HeaderLink, PageHeader } from '../components/ui/PageHeader';
import { Panel } from '../components/ui/Panel';

type RangePreset = '7' | '30' | 'custom';

export default function TrainingHistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const preset = (searchParams.get('range') as RangePreset) || '7';
  const customFrom = searchParams.get('from') ?? addDays(todayIso(), -29);
  const customTo = searchParams.get('to') ?? todayIso();

  const [data, setData] = useState<Awaited<ReturnType<typeof api.getTrainingHistory>> | null>(null);
  const [error, setError] = useState('');
  const [draftFrom, setDraftFrom] = useState(customFrom);
  const [draftTo, setDraftTo] = useState(customTo);

  const load = useCallback(async () => {
    try {
      if (preset === 'custom') {
        setData(await api.getTrainingHistory({ from: customFrom, to: customTo }));
      } else {
        setData(await api.getTrainingHistory({ days: Number(preset) }));
      }
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }, [preset, customFrom, customTo]);

  useEffect(() => {
    void load();
  }, [load]);

  const setPreset = (next: RangePreset) => {
    if (next === 'custom') {
      setSearchParams({ range: 'custom', from: draftFrom, to: draftTo });
    } else {
      setSearchParams({ range: next });
    }
  };

  const applyCustomRange = () => {
    if (draftFrom > draftTo) return;
    setSearchParams({ range: 'custom', from: draftFrom, to: draftTo });
  };

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!data) return <TrainingSkeleton variant="history" />;

  const activeDays = data.days.filter((d) => d.activityCount > 0).length;

  return (
    <div className="ui-page ui-page-utility trn-page">
      <PageHeader
        eyebrow="Training"
        title="Activity history"
        subtitle={`${formatDayLabel(data.from)} to ${formatDayLabel(data.to)}${activeDays > 0 ? ` · ${activeDays} active days` : ''}`}
        actions={<HeaderLink to="/workout" primary>Today</HeaderLink>}
      />

      <Panel title="Range">
        <HistoryRangeBar preset={preset} onSelect={setPreset} />
        {preset === 'custom' && (
          <HistoryCustomRange
            draftFrom={draftFrom}
            draftTo={draftTo}
            maxDate={todayIso()}
            onFromChange={setDraftFrom}
            onToChange={setDraftTo}
            onApply={applyCustomRange}
          />
        )}
      </Panel>

      <LoadHero
        tone="active"
        date={data.to}
        showDateRail={false}
        headline={`${data.totals.activityCount} activities · ${data.totals.totalVolumeKg.toLocaleString()} kg total`}
        stats={
          <LoadStatGrid>
            <StatTile label="Activities" value={String(data.totals.activityCount)} />
            <StatTile label="Volume" value={data.totals.totalVolumeKg.toLocaleString()} unit="kg" tone="good" />
            <StatTile label="Cardio" value={String(data.totals.cardioMinutes)} unit="min" />
            {data.totals.cardioDistanceKm > 0 ? (
              <StatTile label="Distance" value={String(data.totals.cardioDistanceKm)} unit="km" />
            ) : data.totals.avgStrain != null ? (
              <StatTile label="Avg strain" value={String(data.totals.avgStrain)} tone="warn" />
            ) : (
              <StatTile label="Active days" value={String(activeDays)} />
            )}
          </LoadStatGrid>
        }
      />

      {data.days.length > 0 && <HistoryHeatStrip days={data.days} />}

      <Panel title="Daily breakdown" accent="strain">
        {data.days.length === 0 ? (
          <div className="ui-empty">
            No training data in this range.
            <HeaderLink to="/chat" className="ui-empty-cta">Ask Coach</HeaderLink>
          </div>
        ) : (
          <ul className="trn-history-list">
            {data.days.map((day) => (
              <HistoryDayCard key={day.date} day={day} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
