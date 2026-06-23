import { formatStrain } from '../../lib/format';

function recoveryBarClass(pct: number): string {

  if (pct >= 67) return 'tod-week-bar-rec-good';

  if (pct >= 34) return 'tod-week-bar-rec-moderate';

  return 'tod-week-bar-rec-poor';

}



type WeekTrendDay = {

  date: string;

  recovery: number | null;

  strain: number | null;

};



export function WhoopWeekChart({

  trend,

  maxRecovery = 100,

  strainMax = 21,

  selectedDate,

  onSelectDate,

}: {

  trend: WeekTrendDay[];

  maxRecovery?: number;

  strainMax?: number;

  selectedDate?: string;

  onSelectDate?: (date: string) => void;

}) {

  if (trend.length < 2) return null;



  const latestIdx = trend.length - 1;

  const latest = trend[latestIdx];

  const activeDate = selectedDate ?? latest?.date;

  const activeDay = trend.find((d) => d.date === activeDate) ?? latest;



  return (

    <div className="tod-week-chart">

      <div className="tod-week-head">

        <span className="tod-week-title">7-day load</span>

        <div className="tod-week-latest">

          {activeDay?.recovery != null && (

            <span className="tod-week-latest-rec">{Math.round(activeDay.recovery)}% recovery</span>

          )}

          {activeDay?.strain != null && (

            <span className="tod-week-latest-strain">{formatStrain(activeDay.strain)} strain</span>

          )}

        </div>

      </div>



      <div className="tod-week-cols">

        {trend.map((d) => {

          const recPct =

            d.recovery != null ? Math.max(4, Math.round((d.recovery / maxRecovery) * 100)) : 0;

          const strainPct =

            d.strain != null ? Math.max(4, Math.round((d.strain / strainMax) * 100)) : 0;

          const isSelected = d.date === activeDate;

          const dayLabel = String(d.date).slice(5).replace('-', '/');

          const title = `${String(d.date)}: recovery ${d.recovery ?? 'n/a'}%, strain ${d.strain ?? 'n/a'}`;



          const colClass = `tod-week-col${isSelected ? ' tod-week-col-selected' : ''}${onSelectDate ? ' tod-week-col-clickable' : ''}`;



          const inner = (

            <>

              <div className="tod-week-values" aria-hidden>

                {d.recovery != null ? (

                  <span className={`tod-week-val tod-week-val-rec ${recoveryBarClass(d.recovery)}`}>

                    {Math.round(d.recovery)}

                  </span>

                ) : (

                  <span className="tod-week-val tod-week-val-empty">·</span>

                )}

                {d.strain != null ? (

                  <span className="tod-week-val tod-week-val-strain">{formatStrain(d.strain)}</span>

                ) : (

                  <span className="tod-week-val tod-week-val-empty">·</span>

                )}

              </div>



              <div className="tod-week-bar-group">

                <div className="tod-week-bar-track" aria-hidden>

                  {d.recovery != null ? (

                    <div

                      className={`tod-week-bar tod-week-bar-recovery ${recoveryBarClass(d.recovery)}`}

                      style={{ height: `${recPct}%` }}

                    />

                  ) : (

                    <div className="tod-week-bar tod-week-bar-empty" />

                  )}

                </div>

                <div className="tod-week-bar-track tod-week-bar-track-strain" aria-hidden>

                  {d.strain != null ? (

                    <div

                      className="tod-week-bar tod-week-bar-strain"

                      style={{ height: `${strainPct}%` }}

                    />

                  ) : (

                    <div className="tod-week-bar tod-week-bar-empty" />

                  )}

                </div>

              </div>

              <span className="tod-week-day">{dayLabel}</span>

            </>

          );



          if (onSelectDate) {

            return (

              <button

                key={String(d.date)}

                type="button"

                className={colClass}

                title={title}

                aria-pressed={isSelected}

                aria-label={`${dayLabel}, recovery ${d.recovery ?? 'n/a'} percent, strain ${d.strain ?? 'n/a'}`}

                onClick={() => onSelectDate(d.date)}

              >

                {inner}

              </button>

            );

          }



          return (

            <div key={String(d.date)} className={colClass} title={title}>

              {inner}

            </div>

          );

        })}

      </div>



      <div className="tod-week-legend">

        <span className="tod-week-legend-item">

          <span className="tod-week-swatch tod-week-swatch-recovery" />

          Recovery

        </span>

        <span className="tod-week-legend-item">

          <span className="tod-week-swatch tod-week-swatch-strain" />

          Strain

        </span>

        {onSelectDate && <span className="tod-week-legend-hint">Tap a day for sleep</span>}

      </div>

    </div>

  );

}

