export function LoadError({
  title,
  message,
  onRetry,
}: {
  title: string;
  message?: string;
  onRetry: () => void;
}) {
  return (
    <section className="load-error">
      <div>
        <h2>{title}</h2>
        {message && <p role="alert">{message}</p>}
      </div>
      <button className="ui-btn" type="button" onClick={onRetry}>Try again</button>
    </section>
  );
}
