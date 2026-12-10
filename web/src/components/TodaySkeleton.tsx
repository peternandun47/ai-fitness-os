export function TodaySkeleton() {
  return (
    <div className="trn-page tod-page daily-page daily-loading" role="status">
      <span className="sr-only">Loading Today</span>
      <div className="skeleton daily-loading-heading" aria-hidden />
      <div className="daily-actions" aria-hidden>
        <div className="skeleton daily-loading-action" />
        <div className="skeleton daily-loading-action" />
        <div className="skeleton daily-loading-action" />
      </div>
      <div className="skeleton daily-loading-hero" aria-hidden />
    </div>
  );
}
