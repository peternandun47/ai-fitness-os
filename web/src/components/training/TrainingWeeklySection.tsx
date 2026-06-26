import { useState } from 'react';
import type { TrainingDashboardResponse } from '../../lib/api';
import { TrainingMuscleBreakdown } from './TrainingMuscleBreakdown';
import { TrainingVolumeChart } from './TrainingVolumeChart';
import { TrainingWeeklyBreakdown } from './TrainingWeeklyBreakdown';

type SectionTab = 'weekly' | 'muscles';

export function TrainingWeeklySection({ data }: { data: TrainingDashboardResponse }) {
  const [tab, setTab] = useState<SectionTab>('weekly');

  return (
    <section className="ui-panel trn-bento-weekly trn-bento-chart">
      <div className="ui-panel-head trn-panel-head-tabs">
        <div className="trn-panel-tabs" role="tablist" aria-label="Weekly training views">
          <button
            type="button"
            role="tab"
            id="trn-tab-weekly"
            aria-selected={tab === 'weekly'}
            aria-controls="trn-panel-weekly"
            className={`trn-panel-tab${tab === 'weekly' ? ' trn-panel-tab-active' : ''}`}
            onClick={() => setTab('weekly')}
          >
            Weekly strength
          </button>
          <button
            type="button"
            role="tab"
            id="trn-tab-muscles"
            aria-selected={tab === 'muscles'}
            aria-controls="trn-panel-muscles"
            className={`trn-panel-tab${tab === 'muscles' ? ' trn-panel-tab-active' : ''}`}
            onClick={() => setTab('muscles')}
          >
            Muscle groups
          </button>
        </div>
      </div>

      <div className="ui-panel-body">
        {tab === 'weekly' ? (
          <div id="trn-panel-weekly" role="tabpanel" aria-labelledby="trn-tab-weekly" className="trn-weekly-panel">
            <TrainingVolumeChart
              weeks={data.weeklyVolume}
              fourWeekAvgVolumeKg={data.fourWeekAvgVolumeKg}
            />
            <TrainingWeeklyBreakdown weeks={data.weeklyVolume} />
          </div>
        ) : (
          <div id="trn-panel-muscles" role="tabpanel" aria-labelledby="trn-tab-muscles">
            <TrainingMuscleBreakdown weeks={data.weeklyVolume} />
          </div>
        )}
      </div>
    </section>
  );
}
