import { HeaderLink } from '../ui/PageHeader';
import type { TrainingActivityDetail } from '../../lib/api';
import { groupActivitiesByTime } from './utils';
import { ActivityRow } from './ActivityRow';

export function ActivityFeed({
  activities,
  expanded,
  onToggle,
}: {
  activities: TrainingActivityDetail[];
  expanded: Set<string>;
  onToggle: (id: string) => void;
}) {
  if (activities.length === 0) {
    return (
      <div className="ui-empty ui-empty-compact trn-feed-empty">
        <p className="trn-feed-empty-title">Nothing logged for this day yet.</p>
        <p className="trn-feed-empty-sub">Tell Coach what you did, or use the log panel.</p>
        <HeaderLink to="/chat" primary className="ui-empty-cta">
          Open Coach
        </HeaderLink>
      </div>
    );
  }

  const groups = groupActivitiesByTime(activities);
  let rowIndex = 0;

  return (
    <div className="trn-feed">
      {groups.map((group) => (
        <section key={group.label} className="trn-feed-group">
          <h3 className="trn-feed-group-label">{group.label}</h3>
          <ul className="trn-feed-list">
            {group.items.map((activity) => {
              const idx = rowIndex++;
              return (
                <ActivityRow
                  key={activity.id}
                  activity={activity}
                  expanded={expanded.has(activity.id)}
                  onToggle={() => onToggle(activity.id)}
                  index={idx}
                />
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
