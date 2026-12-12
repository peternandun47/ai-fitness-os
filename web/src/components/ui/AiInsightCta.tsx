type AiInsightCtaProps = {
  loading?: boolean;
  disabled?: boolean;
  onClick: () => void;
  label?: string;
  className?: string;
};

/** On-demand LLM insight — dashboards load rules-based data first. */
export function AiInsightCta({
  loading = false,
  disabled = false,
  onClick,
  label = 'Get AI coach insights',
  className = '',
}: AiInsightCtaProps) {
  return (
    <button
      type="button"
      className={`ui-ai-insight-cta${className ? ` ${className}` : ''}`}
      onClick={onClick}
      disabled={loading || disabled}
    >
      {loading ? (
        <>
          <span className="ui-ai-insight-pulse" aria-hidden />
          Generating…
        </>
      ) : (
        label
      )}
    </button>
  );
}
