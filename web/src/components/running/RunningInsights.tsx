import { useState } from 'react';
import { AiInsightCta } from '../ui/AiInsightCta';
import type { RunningInsight, RunningInsightsBundle, RunningNarrativeInsight } from '../../lib/api';

type InsightPeriod = 'weekly' | 'monthly';

const CATEGORY_LABEL: Record<RunningInsight['category'], string> = {
  distance: 'Distance',
  pace: 'Pace',
  time: 'Time',
  health: 'Health',
};

export function RunningInsights({
  insights,
  narrativesLoading = false,
  onLoadNarratives,
}: {
  insights: RunningInsightsBundle;
  narrativesLoading?: boolean;
  onLoadNarratives?: () => void;
}) {
  const [period, setPeriod] = useState<InsightPeriod>('weekly');
  const items = period === 'weekly' ? insights.weekly : insights.monthly;
  const narrative = period === 'weekly' ? insights.weeklyNarrative : insights.monthlyNarrative;
  const needsAi =
    Boolean(narrative) &&
    narrative?.source !== 'llm' &&
    Boolean(onLoadNarratives);

  return (
    <div className="run-insights">
      <div className="run-insights-toolbar">
        <p className="run-insights-lead">
          {period === 'weekly'
            ? 'This week plus your prior 3 weeks: coach read on distance, pace, time, and health.'
            : 'Last 8 weeks: how your block is shaping fitness and health.'}
        </p>
        <div className="run-segment" role="group" aria-label="Insight period">
          <button
            type="button"
            className={`run-segment-btn${period === 'weekly' ? ' run-segment-btn-active' : ''}`}
            onClick={() => setPeriod('weekly')}
          >
            Weekly
          </button>
          <button
            type="button"
            className={`run-segment-btn${period === 'monthly' ? ' run-segment-btn-active' : ''}`}
            onClick={() => setPeriod('monthly')}
          >
            Monthly
          </button>
        </div>
      </div>

      {narrative && <NarrativeBlock narrative={narrative} />}

      {needsAi && (
        <AiInsightCta
          loading={narrativesLoading}
          onClick={onLoadNarratives!}
          label="Get AI running insights"
        />
      )}

      <h3 className="run-insights-by-numbers">By the numbers</h3>
      <ul className="run-insights-list">
        {items.map((item, i) => (
          <li key={`${period}-${item.category}-${i}`}>
            <InsightCard insight={item} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function NarrativeBlock({ narrative }: { narrative: RunningNarrativeInsight }) {
  return (
    <article className={`run-insight-narrative run-insight-narrative-${narrative.source}`}>
      <header className="run-insight-narrative-head">
        <h3 className="run-insight-narrative-title">{narrative.headline}</h3>
        {narrative.source === 'llm' && <span className="run-insight-narrative-badge">AI coach</span>}
      </header>
      <p className="run-insight-narrative-summary">{narrative.summary}</p>
      <div className="run-insight-narrative-cols">
        <div>
          <span className="run-insight-narrative-label">Running</span>
          <p>{narrative.performance}</p>
        </div>
        <div>
          <span className="run-insight-narrative-label">Health</span>
          <p>{narrative.health}</p>
        </div>
      </div>
      <p className="run-insight-narrative-suggestion">
        <strong>Next:</strong> {narrative.suggestion}
      </p>
    </article>
  );
}

function InsightCard({ insight }: { insight: RunningInsight }) {
  return (
    <article className={`run-insight run-insight-${insight.tone}`}>
      <header className="run-insight-head">
        <span className={`run-insight-cat run-insight-cat-${insight.category}`}>
          {CATEGORY_LABEL[insight.category]}
        </span>
        <h3 className="run-insight-title">{insight.title}</h3>
      </header>
      <p className="run-insight-metric">{insight.metric}</p>
      <p className="run-insight-body">{insight.body}</p>
    </article>
  );
}
