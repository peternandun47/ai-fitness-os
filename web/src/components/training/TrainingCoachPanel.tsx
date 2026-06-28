import { Link } from 'react-router-dom';
import { LogComposer } from './LogComposer';

export function TrainingCoachPanel({
  text,
  onChange,
  onSubmit,
  logging,
  logResult,
  examples,
  onExample,
  className = '',
}: {
  text: string;
  onChange: (v: string) => void;
  onSubmit: (spoken?: string) => void;
  logging: boolean;
  logResult: string | null;
  examples: string[];
  onExample: (ex: string) => void;
  className?: string;
}) {
  return (
    <aside className={`trn-coach-panel${className ? ` ${className}` : ''}`}>
      <div className="trn-coach-panel-ambient" aria-hidden />
      <div className="trn-coach-panel-glow" aria-hidden />
      <header className="trn-coach-panel-head">
        <p className="trn-coach-panel-eyebrow">Coach</p>
        <div className="trn-coach-panel-head-row">
          <h2 className="trn-coach-panel-title">Log session</h2>
          <Link to="/chat" className="trn-coach-panel-chat">
            Open chat
          </Link>
        </div>
        <p className="trn-coach-panel-sub">
          Describe sets in plain language. Volume and fatigue are parsed automatically.
        </p>
      </header>
      <div className="trn-coach-panel-body">
        <LogComposer
          text={text}
          onChange={onChange}
          onSubmit={onSubmit}
          logging={logging}
          logResult={logResult}
          examples={examples}
          onExample={onExample}
        />
      </div>
    </aside>
  );
}
