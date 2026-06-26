import { useCallback, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import type { NutritionHistoryDay } from '../../lib/api';
import type { NutritionWeekBucket } from './nut-weekly';
import {
  dayMacroTargets,
  formatMacroG,
  nutritionDayToneClass,
  weekStartMonday,
} from './nut-weekly';
import { stripYearFromChartLabel } from '../../lib/string-utils';
import { formatShortDate, formatWeekday, todayIso } from '../training/utils';

function formatMin(n: number): string {
  if (n <= 0) return '—';
  return String(n);
}

function MacroDetailCell({
  label,
  eaten,
  target,
  unit,
}: {
  label: string;
  eaten: number;
  target: number;
  unit: string;
}) {
  const pct = target > 0 ? Math.min(100, Math.round((eaten / target) * 100)) : 0;
  return (
    <div className="nut-weekly-macro-cell">
      <span className="nut-weekly-macro-label">{label}</span>
      <span className="nut-weekly-macro-value">
        {eaten.toLocaleString()}
        {unit}
        <small> / {target.toLocaleString()}{unit}</small>
      </span>
      <div className="nut-weekly-macro-bar" aria-hidden>
        <span className="nut-weekly-macro-bar-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function DayMacroDetail({ day }: { day: NutritionHistoryDay }) {
  const targets = dayMacroTargets(day.caloriesTarget, day.proteinTarget);
  return (
    <div className="nut-weekly-day-detail">
      <div className="nut-weekly-macro-grid">
        <MacroDetailCell label="Calories" eaten={day.caloriesEaten} target={day.caloriesTarget} unit=" kcal" />
        <MacroDetailCell label="Protein" eaten={day.proteinEaten} target={day.proteinTarget} unit="g" />
        <MacroDetailCell label="Fat" eaten={day.fatEaten} target={targets.fatG} unit="g" />
        <MacroDetailCell label="Carbs" eaten={day.carbsEaten} target={targets.carbsG} unit="g" />
        <MacroDetailCell label="Fiber" eaten={day.fiberEaten} target={targets.fiberG} unit="g" />
      </div>
      <Link to={`/food/${day.date}`} className="nut-weekly-day-open-link">
        Open full day →
      </Link>
    </div>
  );
}

function WeekDayRows({ week }: { week: NutritionWeekBucket }) {
  const days = [...week.days].filter((d) => d.mealCount > 0).sort((a, b) => b.date.localeCompare(a.date));
  const today = todayIso();
  const [expandedDay, setExpandedDay] = useState<string | null>(
    days.some((d) => d.date === today) ? today : days[0]?.date ?? null
  );

  const toggleDay = useCallback((date: string) => {
    setExpandedDay((prev) => (prev === date ? null : date));
  }, []);

  const onDayKeyDown = (date: string, e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleDay(date);
    }
  };

  if (days.length === 0) {
    return <p className="nut-weekly-none">No meals logged this week.</p>;
  }

  return (
    <div className="nut-weekly-day-panel">
      <div className="nut-weekly-day-head" role="row">
        <span className="nut-weekly-day-th">Day</span>
        <span className="nut-weekly-day-th">Meals</span>
        <span className="nut-weekly-day-th">Cal</span>
        <span className="nut-weekly-day-th">Pro</span>
        <span className="nut-weekly-day-th">Fat</span>
        <span className="nut-weekly-day-th">Carb</span>
        <span className="nut-weekly-day-th">Fib</span>
        <span className="nut-weekly-day-th">Hit</span>
      </div>
      {days.map((day) => {
        const dayClass = nutritionDayToneClass(day.date);
        const isOpen = expandedDay === day.date;
        return (
          <div
            key={day.date}
            className={`nut-weekly-day-block ${dayClass}${isOpen ? ' nut-weekly-day-block-open' : ''}`}
          >
            <div
              className="nut-weekly-day-row nut-weekly-day-row-clickable"
              role="button"
              tabIndex={0}
              aria-expanded={isOpen}
              onClick={() => toggleDay(day.date)}
              onKeyDown={(e) => onDayKeyDown(day.date, e)}
            >
              <span className="nut-weekly-day-date-cell">
                <span className={`nut-weekly-day-chevron${isOpen ? ' nut-weekly-day-chevron-open' : ''}`} aria-hidden />
                <span className="nut-weekly-day-date">{formatWeekday(day.date)}</span>
              </span>
              <span className="nut-weekly-day-cell">{day.mealCount}</span>
              <span className="nut-weekly-day-cell">{day.caloriesEaten.toLocaleString()}</span>
              <span className="nut-weekly-day-cell">{formatMacroG(day.proteinEaten)}</span>
              <span className="nut-weekly-day-cell">{formatMacroG(day.fatEaten)}</span>
              <span className="nut-weekly-day-cell">{formatMacroG(day.carbsEaten)}</span>
              <span className="nut-weekly-day-cell">{formatMacroG(day.fiberEaten)}</span>
              <span className="nut-weekly-day-cell">
                <span className={`nut-hit-badge${day.proteinHit ? ' nut-hit-badge-yes' : ''}`}>
                  {day.proteinHit ? '✓' : '—'}
                </span>
              </span>
            </div>
            {isOpen && <DayMacroDetail day={day} />}
          </div>
        );
      })}
    </div>
  );
}

export function NutritionWeeklyBreakdown({ weeks }: { weeks: NutritionWeekBucket[] }) {
  const currentWeek = weekStartMonday(todayIso());
  const ordered = [...weeks].reverse();
  const [expandedWeek, setExpandedWeek] = useState<string | null>(currentWeek);

  const toggleWeek = useCallback((weekStart: string, hasData: boolean) => {
    if (!hasData) return;
    setExpandedWeek((prev) => (prev === weekStart ? null : weekStart));
  }, []);

  const onSummaryKeyDown = (weekStart: string, hasData: boolean, e: KeyboardEvent) => {
    if (!hasData) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleWeek(weekStart, hasData);
    }
  };

  return (
    <div className="nut-weekly">
      <header className="nut-weekly-head">
        <span className="nut-weekly-head-week">Week</span>
        <span className="nut-weekly-head-macro">Cal</span>
        <span className="nut-weekly-head-macro">Pro</span>
        <span className="nut-weekly-head-macro">Fat</span>
        <span className="nut-weekly-head-macro">Carb</span>
        <span className="nut-weekly-head-macro">Fib</span>
        <span className="nut-weekly-head-macro">Days</span>
        <span className="nut-weekly-head-macro">Hit</span>
      </header>

      <div className="nut-weekly-stack">
        {ordered.map((w) => {
          const isCurrent = w.weekStart === currentWeek;
          const isOpen = expandedWeek === w.weekStart;
          const hasData = w.daysLogged > 0;
          const label = stripYearFromChartLabel(formatShortDate(w.weekStart));
          const delta =
            w.calorieDelta != null && w.calorieDelta !== 0
              ? `${w.calorieDelta > 0 ? '+' : ''}${w.calorieDelta} kcal`
              : null;

          return (
            <section
              key={w.weekStart}
              className={`nut-weekly-block${isCurrent ? ' nut-weekly-block-current' : ''}${isOpen ? ' nut-weekly-block-open' : ''}${!hasData ? ' nut-weekly-block-empty' : ''}`}
            >
              <div className="nut-weekly-sheet">
                <div
                  className={`nut-weekly-summary-row${hasData ? ' nut-weekly-summary-row-clickable' : ''}`}
                  role={hasData ? 'button' : undefined}
                  tabIndex={hasData ? 0 : undefined}
                  aria-expanded={hasData ? isOpen : undefined}
                  onClick={hasData ? () => toggleWeek(w.weekStart, true) : undefined}
                  onKeyDown={(e) => onSummaryKeyDown(w.weekStart, hasData, e)}
                >
                  <span className="nut-weekly-cell nut-weekly-cell-week">
                    <span className="nut-weekly-trigger-week">
                      {hasData && (
                        <span className={`nut-weekly-chevron${isOpen ? ' nut-weekly-chevron-open' : ''}`} aria-hidden />
                      )}
                      <span className="nut-weekly-date-wrap">
                        <span className="nut-weekly-date">{label}</span>
                        {isCurrent && <span className="nut-weekly-now">This week</span>}
                        {delta && <span className="nut-weekly-delta">{delta}</span>}
                      </span>
                    </span>
                  </span>
                  <span className="nut-weekly-cell nut-weekly-col-cal">
                    {hasData ? w.totalCalories.toLocaleString() : '—'}
                  </span>
                  <span className="nut-weekly-cell nut-weekly-col-macro">
                    {hasData ? formatMacroG(w.totalProtein) : '—'}
                  </span>
                  <span className="nut-weekly-cell nut-weekly-col-macro">
                    {hasData ? formatMacroG(w.totalFat) : '—'}
                  </span>
                  <span className="nut-weekly-cell nut-weekly-col-macro">
                    {hasData ? formatMacroG(w.totalCarbs) : '—'}
                  </span>
                  <span className="nut-weekly-cell nut-weekly-col-macro">
                    {hasData ? formatMacroG(w.totalFiber) : '—'}
                  </span>
                  <span className="nut-weekly-cell nut-weekly-col-days">
                    {hasData ? formatMin(w.daysLogged) : '—'}
                  </span>
                  <span className="nut-weekly-cell nut-weekly-col-hit">
                    {hasData ? `${w.proteinHitRate}%` : '—'}
                  </span>
                </div>

                {isOpen && hasData && <WeekDayRows week={w} />}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
