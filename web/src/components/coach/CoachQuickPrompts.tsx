export function CoachQuickPrompts({
  prompts,
  onPrompt,
  disabled,
}: {
  prompts: string[];
  onPrompt: (text: string) => void;
  disabled?: boolean;
}) {
  if (prompts.length === 0) return null;

  return (
    <div className="coach-quick-actions" role="group" aria-label="Suggested prompts">
      {prompts.map((q) => (
        <button
          key={q}
          type="button"
          className="coach-quick-btn"
          disabled={disabled}
          onClick={() => onPrompt(q)}
        >
          {q}
        </button>
      ))}
    </div>
  );
}
