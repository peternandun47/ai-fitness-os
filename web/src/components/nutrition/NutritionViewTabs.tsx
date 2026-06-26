export type NutritionView = 'daily' | 'weekly';

export function NutritionViewTabs({
  view,
  onChange,
}: {
  view: NutritionView;
  onChange: (view: NutritionView) => void;
}) {
  return (
    <div className="nut-view-tabs" role="tablist" aria-label="Nutrition view">
      <button
        type="button"
        role="tab"
        id="nut-view-daily"
        aria-selected={view === 'daily'}
        className={`nut-view-tab${view === 'daily' ? ' nut-view-tab-active' : ''}`}
        onClick={() => onChange('daily')}
      >
        Daily
      </button>
      <button
        type="button"
        role="tab"
        id="nut-view-weekly"
        aria-selected={view === 'weekly'}
        className={`nut-view-tab${view === 'weekly' ? ' nut-view-tab-active' : ''}`}
        onClick={() => onChange('weekly')}
      >
        Weekly
      </button>
    </div>
  );
}
