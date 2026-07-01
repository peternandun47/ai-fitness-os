import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { formatShortDate } from './progress-utils';

export function ProgressWeightCard({
  weight,
  onWeightChange,
  onLog,
  logging,
  recentLogs,
}: {
  weight: string;
  onWeightChange: (value: string) => void;
  onLog: () => void;
  logging: boolean;
  recentLogs: Array<{ date: string; kg: number }>;
}) {
  return (
    <div className="progress-weight-card">
      <div className="progress-weight-card-head">
        <div>
          <span className="progress-weight-card-label">Log weigh-in</span>
          <p className="progress-weight-card-hint">
            Updates your timeline and Today deficit pacing.
          </p>
        </div>
      </div>

      <div className="progress-weight-row">
        <Input
          label="Weight (kg)"
          type="number"
          step="0.1"
          placeholder="e.g. 75.4"
          value={weight}
          onChange={(e) => onWeightChange(e.target.value)}
        />
        <Button
          type="button"
          variant="default"
          className="progress-weight-log-btn ui-btn-primary"
          onClick={onLog}
          disabled={logging}
        >
          {logging ? 'Logging…' : 'Log weight'}
        </Button>
      </div>

      {recentLogs.length > 0 && (
        <ul className="progress-recent-logs" aria-label="Recent weigh-ins">
          {recentLogs.map((log) => (
            <li key={log.date} className="progress-recent-log">
              <span className="progress-recent-log-kg">{log.kg.toFixed(1)} kg</span>
              <span className="progress-recent-log-date">{formatShortDate(log.date)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
