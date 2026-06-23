import type { TodayResponse } from '../../lib/api';

function formatStrain(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function fmt(value: number | null | undefined): string {
  if (value == null) return 'n/a';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function TodayBrief({
  data,
  strainMax,
}: {
  data: TodayResponse;
  strainMax: number;
}) {
  const brief = data.coachBrief;
  const strain = data.load.strainToday ?? data.wearable.strainScore;
  const recovery = data.readiness.whoopRecoveryPct ?? data.wearable.recoveryScore;

  const stats = [
    { label: 'Recovery', value: recovery != null ? `${Math.round(recovery)}%` : 'n/a', tone: 'recovery' },
    { label: 'Strain', value: strain != null ? formatStrain(strain) : 'n/a', tone: 'strain' },
    {
      label: 'Sleep',
      value: fmt(data.readiness.sleepHours ?? data.wearable.sleepHours),
      unit: data.readiness.sleepHours != null || data.wearable.sleepHours != null ? 'h' : undefined,
      tone: 'neutral',
    },
    { label: 'HRV', value: fmt(data.wearable.hrvMs), unit: 'ms', tone: 'neutral' },
    { label: 'Calories left', value: String(data.nutrition.caloriesRemaining), unit: 'kcal', tone: 'calories' },
    { label: 'Protein left', value: String(data.nutrition.proteinRemaining), unit: 'g', tone: 'protein' },
    { label: 'Hard days', value: String(data.load.weeklyHardDays), unit: '/ 7', tone: 'strain' },
    { label: 'Cardio', value: String(data.load.weeklyCardioMinutes), unit: 'min/wk', tone: 'neutral' },
  ];

  const hasSections = brief?.sections && brief.sections.length > 0;
  const hasInsights = data.insights.length > 0;
  const hasRecs = Boolean(data.recommendations.workout || data.recommendations.cardio || data.recommendations.recovery);

  if (!brief && !hasInsights && !hasRecs) return null;

  return (
    <section className="tod-brief">
      <div className="tod-brief-head">
        <div>
          <h2 className="tod-brief-title">Daily brief</h2>
          {brief?.priorityAction && (
            <p className="tod-brief-priority">{brief.priorityAction}</p>
          )}
        </div>
        {brief && (
          <span className={`tod-brief-source${brief.source === 'llm' ? ' tod-brief-source-llm' : ''}`}>
            {brief.source === 'llm' ? 'AI coach' : 'Rules engine'}
          </span>
        )}
      </div>

      <div className="tod-brief-stats">
        {stats.map((s) => (
          <div key={s.label} className={`tod-brief-stat tod-brief-stat-${s.tone}`}>
            <span className="tod-brief-stat-label">{s.label}</span>
            <span className="tod-brief-stat-value">
              {s.value}
              {s.unit && <small>{s.unit}</small>}
            </span>
          </div>
        ))}
      </div>

      {hasInsights && (
        <div className="tod-brief-insights">
          <p className="tod-brief-insights-label">Active signals</p>
          <div className="tod-insights">
            {data.insights.map((ins, i) => (
              <span key={`${ins.type}-${i}`} className={`tod-insight tod-insight-${ins.type}`}>
                {ins.text}
              </span>
            ))}
          </div>
        </div>
      )}

      {hasSections && (
        <div className="tod-brief-grid">
          {brief!.sections.map((section) => (
            <article key={section.title} className="tod-brief-section">
              <h3 className="tod-brief-section-title">{section.title}</h3>
              <p className="tod-brief-section-summary">{section.summary}</p>
              {section.bullets.length > 0 && (
                <ul className="tod-brief-bullets">
                  {section.bullets.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      )}

      {hasRecs && (
        <div className="tod-brief-recs">
          <div className="tod-brief-rec">
            <span className="tod-brief-rec-label">Training</span>
            <p>{data.recommendations.workout}</p>
          </div>
          <div className="tod-brief-rec">
            <span className="tod-brief-rec-label">Cardio</span>
            <p>{data.recommendations.cardio}</p>
          </div>
          <div className="tod-brief-rec">
            <span className="tod-brief-rec-label">Recovery</span>
            <p>{data.recommendations.recovery}</p>
          </div>
        </div>
      )}

      {data.calorieAdjustmentReason && (
        <p className="tod-brief-footnote">{data.calorieAdjustmentReason}</p>
      )}
    </section>
  );
}
