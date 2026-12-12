import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { formatShortDate } from './progress-utils';

export function ProgressWeightCard({
  weight, onWeightChange, onLog, logging, disabled, latestWeight, recentLogs, notice,
}: {
  weight: string;
  onWeightChange: (value: string) => void;
  onLog: () => void;
  logging: boolean;
  disabled: boolean;
  latestWeight: number | null;
  recentLogs: Array<{ date: string; kg: number }>;
  notice: { tone: 'success' | 'error'; text: string } | null;
}) {
  return (
    <section className="progress-side-panel" aria-labelledby="progress-weigh-in-title">
      <h2 id="progress-weigh-in-title">Log a weigh-in</h2>
      <form className="progress-weight-row" onSubmit={(event) => {
        event.preventDefault();
        onLog();
      }}>
        <Input
          id="progress-weigh-in"
          label="Weight (kg)"
          type="number"
          inputMode="decimal"
          step="any"
          placeholder={latestWeight?.toFixed(1) ?? 'e.g. 75.4'}
          value={weight}
          onChange={(event) => onWeightChange(event.target.value)}
          disabled={logging}
        />
        <Button type="submit" variant="default" className="progress-weight-log-btn ui-btn-primary" disabled={disabled}>
          {logging ? 'Saving…' : 'Save weight'}
        </Button>
      </form>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      <h3>Recent weigh-ins</h3>
      {recentLogs.length > 0 ? (
        <ul className="progress-recent-logs">
          {recentLogs.map((log) => (
            <li key={log.date} className="progress-recent-log">
              <time dateTime={log.date}>{formatShortDate(log.date)}</time>
              <strong>{log.kg.toFixed(1)} kg</strong>
            </li>
          ))}
        </ul>
      ) : <p className="progress-weight-card-hint">Your recent weigh-ins will appear here.</p>}
    </section>
  );
}
