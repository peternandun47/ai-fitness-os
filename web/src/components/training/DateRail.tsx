import { useEffect } from 'react';
import { formatShortDate, todayIso } from './utils';

export function DateRail({
  date,
  isToday,
  onPrev,
  onNext,
  onToday,
}: {
  date: string;
  isToday: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') onPrev();
      if (e.key === 'ArrowRight' && !isToday) onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isToday, onPrev, onNext]);

  return (
    <div className="trn-date-rail">
      <button type="button" className="trn-rail-btn" onClick={onPrev} aria-label="Previous day">
        ‹
      </button>
      <div className="trn-date-center">
        <span className="trn-date-label">{isToday ? 'Today' : formatShortDate(date)}</span>
        {!isToday && (
          <button type="button" className="trn-jump-today" onClick={onToday}>
            Jump to today
          </button>
        )}
      </div>
      <button
        type="button"
        className="trn-rail-btn"
        onClick={onNext}
        disabled={isToday}
        aria-label="Next day"
      >
        ›
      </button>
    </div>
  );
}

export { todayIso };
