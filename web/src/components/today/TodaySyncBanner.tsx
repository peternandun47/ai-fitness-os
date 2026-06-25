export function TodaySyncBanner({ label }: { label: string }) {
  return (
    <p className="tod-sync-banner" role="status">
      <span className="tod-sync-pulse" aria-hidden />
      {label}
    </p>
  );
}
