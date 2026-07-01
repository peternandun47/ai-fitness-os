import { APP_HERO_LEAD } from '../../lib/brand';

export function CoachWelcome({
  greeting,
  prompts,
  onPrompt,
}: {
  greeting?: string | null;
  prompts: string[];
  onPrompt: (text: string) => void;
}) {
  return (
    <div className="coach-welcome">
      <div className="coach-welcome-mark" aria-hidden>
        <img src="/branding/apex-icon.png" alt="" width={44} height={44} />
      </div>
      <p className="coach-welcome-eyebrow">Apex Coach</p>
      <h2 className="coach-welcome-title">
        {greeting?.trim() || 'What should we focus on today?'}
      </h2>
      <p className="coach-welcome-lead">{APP_HERO_LEAD}</p>
      {prompts.length > 0 && (
        <div className="coach-prompts coach-prompts-welcome">
          {prompts.map((q) => (
            <button key={q} type="button" className="coach-prompt" onClick={() => onPrompt(q)}>
              {q}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
