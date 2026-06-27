import { useState } from 'react';
import { AiInsightCta } from '../ui/AiInsightCta';
import { underscoreToSpace } from '../../lib/string-utils';
import type { AthleteFacts, TodayResponse } from '../../lib/api';

type InsightChip = { type: string; text: string };

function buildFactsSignals(facts: AthleteFacts): InsightChip[] {
  const signals: InsightChip[] = [];
  const { recovery: r, load, nutrition: n } = facts;

  if (r.whoopRecoveryPct != null) {
    const tone = r.whoopRecoveryPct < 34 ? 'warn' : r.whoopRecoveryPct >= 67 ? 'suggest' : 'cap';
    signals.push({ type: tone, text: `WHOOP recovery ${Math.round(r.whoopRecoveryPct)}%` });
  }
  if (r.whoopSleepScore != null) {
    signals.push({ type: 'cap', text: `Sleep score ${Math.round(r.whoopSleepScore)}%` });
  }
  if (r.hrvVsBaselinePct != null) {
    signals.push({
      type: r.hrvVsBaselinePct < -10 ? 'warn' : 'suggest',
      text: `HRV ${r.hrvVsBaselinePct > 0 ? '+' : ''}${Math.round(r.hrvVsBaselinePct)}% vs baseline`,
    });
  }
  if (load.strainToday != null) {
    signals.push({ type: load.strainToday >= 14 ? 'warn' : 'cap', text: `Strain today ${load.strainToday}` });
  }
  if (load.hrZones.today || load.hrZones.week) {
    const parts: string[] = [];
    if (load.hrZones.today) {
      parts.push(
        `Z1–3 ${load.hrZones.today.zone1to3Min}m · Z4–5 ${load.hrZones.today.zone4to5Min}m today`
      );
    }
    if (load.hrZones.week) {
      parts.push(
        `Z1–3 ${load.hrZones.week.zone1to3Min}m · Z4–5 ${load.hrZones.week.zone4to5Min}m this week`
      );
    }
    signals.push({ type: 'suggest', text: `HR zones: ${parts.join(' · ')}` });
  }
  if (load.weeklyRunKm > 0) {
    signals.push({
      type: 'suggest',
      text: `${load.weeklyRunKm} km run this week`,
    });
  }
  if (n.proteinRemaining > 25) {
    signals.push({
      type: n.proteinRemaining > 60 ? 'warn' : 'suggest',
      text: `${Math.round(n.proteinRemaining)}g protein remaining`,
    });
  }
  if (n.caloriesRemaining > 0 && n.caloriesEaten > 0) {
    signals.push({ type: 'cap', text: `${Math.round(n.caloriesRemaining)} kcal remaining` });
  }

  return signals;
}

function buildSupplementalSignals(data: TodayResponse): InsightChip[] {
  const signals: InsightChip[] = [];

  if (data.topSoreness.length > 0) {
    const sore = data.topSoreness
      .slice(0, 2)
      .map(([m, s]) => `${underscoreToSpace(m)} ${s}/10`)
      .join(', ');
    signals.push({ type: 'warn', text: `Soreness: ${sore}` });
  }
  if (data.activeInjuries.length > 0) {
    signals.push({
      type: 'block',
      text: `${data.activeInjuries.map((i) => underscoreToSpace(i.body_area)).join(', ')} flagged`,
    });
  }

  const recent =
    data.training.todayActivities.length > 0
      ? data.training.todayActivities
      : data.training.yesterdayActivities;
  if (recent.length > 0) {
    const label = data.training.todayActivities.length > 0 ? 'today' : 'yesterday';
    signals.push({
      type: 'suggest',
      text: `${recent.length} session${recent.length === 1 ? '' : 's'} ${label}: ${recent
        .slice(0, 2)
        .map((a) => a.title)
        .join(', ')}`,
    });
  }

  return signals;
}

function buildDataSignals(data: TodayResponse): InsightChip[] {
  const signals: InsightChip[] = [];
  const { readiness: r, load, nutrition: n } = data;

  if (r.whoopRecoveryPct != null) {
    const tone = r.whoopRecoveryPct < 34 ? 'warn' : r.whoopRecoveryPct >= 67 ? 'suggest' : 'cap';
    signals.push({ type: tone, text: `WHOOP recovery ${Math.round(r.whoopRecoveryPct)}%` });
  }
  if (r.whoopSleepScore != null) {
    signals.push({ type: 'cap', text: `Sleep score ${Math.round(r.whoopSleepScore)}%` });
  }
  if (r.hrvVsBaselinePct != null) {
    signals.push({
      type: r.hrvVsBaselinePct < -10 ? 'warn' : 'suggest',
      text: `HRV ${r.hrvVsBaselinePct > 0 ? '+' : ''}${Math.round(r.hrvVsBaselinePct)}% vs baseline`,
    });
  }
  if (load.strainToday != null) {
    signals.push({ type: load.strainToday >= 14 ? 'warn' : 'cap', text: `Strain today ${load.strainToday}` });
  }
  if (load.hrZones.today || load.hrZones.week) {
    const parts: string[] = [];
    if (load.hrZones.today) {
      parts.push(
        `Z1–3 ${load.hrZones.today.zone1to3Min}m · Z4–5 ${load.hrZones.today.zone4to5Min}m today`
      );
    }
    if (load.hrZones.week) {
      parts.push(
        `Z1–3 ${load.hrZones.week.zone1to3Min}m · Z4–5 ${load.hrZones.week.zone4to5Min}m this week`
      );
    }
    signals.push({ type: 'suggest', text: `HR zones: ${parts.join(' · ')}` });
  }
  if (load.weeklyRunKm > 0) {
    signals.push({
      type: 'suggest',
      text: `${load.weeklyRunKm} km run this week`,
    });
  }
  if (n.proteinRemaining > 25) {
    signals.push({
      type: n.proteinRemaining > 60 ? 'warn' : 'suggest',
      text: `${Math.round(n.proteinRemaining)}g protein remaining`,
    });
  }
  if (n.caloriesRemaining > 0 && n.caloriesEaten > 0) {
    signals.push({ type: 'cap', text: `${Math.round(n.caloriesRemaining)} kcal remaining` });
  }
  if (data.topSoreness.length > 0) {
    const sore = data.topSoreness
      .slice(0, 2)
      .map(([m, s]) => `${underscoreToSpace(m)} ${s}/10`)
      .join(', ');
    signals.push({ type: 'warn', text: `Soreness: ${sore}` });
  }
  if (data.activeInjuries.length > 0) {
    signals.push({
      type: 'block',
      text: `${data.activeInjuries.map((i) => underscoreToSpace(i.body_area)).join(', ')} flagged`,
    });
  }

  const recent =
    data.training.todayActivities.length > 0
      ? data.training.todayActivities
      : data.training.yesterdayActivities;
  if (recent.length > 0) {
    const label = data.training.todayActivities.length > 0 ? 'today' : 'yesterday';
    signals.push({
      type: 'suggest',
      text: `${recent.length} session${recent.length === 1 ? '' : 's'} ${label}: ${recent
        .slice(0, 2)
        .map((a) => a.title)
        .join(', ')}`,
    });
  }

  return signals;
}

function mergeInsights(rules: InsightChip[], signals: InsightChip[]): InsightChip[] {
  const seen = new Set<string>();
  const merged: InsightChip[] = [];
  for (const item of [...rules, ...signals]) {
    const key = item.text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

export function TodayBrief({
  data,
  briefLoading = false,
  onLoadAiBrief,
}: {
  data: TodayResponse;
  briefLoading?: boolean;
  onLoadAiBrief?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const brief = data.coachBrief;
  const hasSections = brief?.sections && brief.sections.length > 0;
  const factSignals = data.athleteFacts
    ? [...buildFactsSignals(data.athleteFacts), ...buildSupplementalSignals(data)]
    : buildDataSignals(data);
  const insightChips = mergeInsights(data.insights, factSignals);
  const confidencePct =
    data.athleteFacts?.confidence?.overall != null
      ? Math.round(data.athleteFacts.confidence.overall * 100)
      : null;
  const snippets = data.athleteSnippets;

  if (!brief && insightChips.length === 0 && !snippets?.progression && !snippets?.memoryLine) return null;

  return (
    <section className={`tod-brief${expanded ? ' tod-brief-expanded' : ' tod-brief-collapsed'}`}>
      <button
        type="button"
        className="tod-brief-toggle"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
      >
        <span className="tod-brief-toggle-label">Daily brief</span>
        {briefLoading && (
          <span className="tod-brief-status" role="status">
            <span className="tod-sync-pulse" aria-hidden />
            Enhancing…
          </span>
        )}
        {confidencePct != null && (
          <span className="tod-brief-confidence" title="Data confidence for today's plan">
            {confidencePct}% data
          </span>
        )}
        <span className="tod-brief-toggle-icon" aria-hidden>{expanded ? '▾' : '▸'}</span>
      </button>

      {expanded && (
        <>
      {(snippets?.progression || snippets?.memoryLine) && (
        <div className="tod-brief-context">
          {snippets.progression && (
            <p className="tod-brief-context-line">
              <span className="tod-brief-context-label">Progression</span>
              {snippets.progression}
            </p>
          )}
          {snippets.memoryLine && (
            <p className="tod-brief-context-line">
              <span className="tod-brief-context-label">Coach memory</span>
              {snippets.memoryLine}
            </p>
          )}
        </div>
      )}

      <div className="tod-brief-head">
        <div className="tod-brief-head-main">
          {brief?.priorityAction && (
            <p className="tod-brief-priority">{brief.priorityAction}</p>
          )}
        </div>
        {brief && (
          <span className={`tod-brief-source${brief.source === 'llm' ? ' tod-brief-source-llm' : ''}`}>
            {brief.source === 'llm' ? 'AI coach' : 'Rules'}
          </span>
        )}
      </div>

      {onLoadAiBrief && brief?.source !== 'llm' && (
        <AiInsightCta loading={briefLoading} onClick={onLoadAiBrief} label="Get AI daily brief" />
      )}

      {insightChips.length > 0 && (
        <div className="tod-brief-insights">
          <p className="tod-brief-insights-label">Key signals</p>
          <div className="tod-insights tod-insights-brief">
            {insightChips.map((ins, i) => (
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

        </>
      )}
    </section>
  );
}