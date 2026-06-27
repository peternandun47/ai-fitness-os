import { useState } from 'react';
import type { RunningDashboardResponse } from '../../lib/api';
import { RunningInsights } from './RunningInsights';
import { RunningVolumeChart } from './RunningVolumeChart';
import { RunningWeeklyBreakdown } from './RunningWeeklyBreakdown';

type SectionTab = 'weekly' | 'insights';

export function RunningWeeklySection({
  data,
  narrativesLoading = false,
  onLoadNarratives,
}: {
  data: RunningDashboardResponse;
  narrativesLoading?: boolean;
  onLoadNarratives?: () => void;
}) {
  const [tab, setTab] = useState<SectionTab>('weekly');

  return (
    <section className="ui-panel run-bento-chart">
      <div className="ui-panel-head run-panel-head-tabs">
        <div className="run-panel-tabs" role="tablist" aria-label="Weekly data views">
          <button
            type="button"
            role="tab"
            id="run-tab-weekly"
            aria-selected={tab === 'weekly'}
            aria-controls="run-panel-weekly"
            className={`run-panel-tab${tab === 'weekly' ? ' run-panel-tab-active' : ''}`}
            onClick={() => setTab('weekly')}
          >
            Weekly run &amp; walk
          </button>
          <button
            type="button"
            role="tab"
            id="run-tab-insights"
            aria-selected={tab === 'insights'}
            aria-controls="run-panel-insights"
            className={`run-panel-tab${tab === 'insights' ? ' run-panel-tab-active' : ''}`}
            onClick={() => setTab('insights')}
          >
            Insights
          </button>
        </div>
      </div>

      <div className="ui-panel-body">
        {tab === 'weekly' ? (
          <div id="run-panel-weekly" role="tabpanel" aria-labelledby="run-tab-weekly">
            <RunningVolumeChart
              weeks={data.weeklyVolume}
              fourWeekAvgDistanceKm={data.fourWeekAvgDistanceKm}
            />
            <RunningWeeklyBreakdown weeks={data.weeklyVolume} />
          </div>
        ) : (
          <div id="run-panel-insights" role="tabpanel" aria-labelledby="run-tab-insights">
            <RunningInsights
              insights={data.insights}
              narrativesLoading={narrativesLoading}
              onLoadNarratives={onLoadNarratives}
            />
          </div>
        )}
      </div>
    </section>
  );
}
