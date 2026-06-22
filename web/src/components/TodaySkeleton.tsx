export function TodaySkeleton() {
  return (
    <div className="today-dashboard">
      <div className="today-topbar">
        <div>
          <div className="skeleton skeleton-eyebrow" />
          <div className="skeleton skeleton-title" style={{ width: 280, height: 32 }} />
          <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.65rem' }}>
            <div className="skeleton skeleton-pill" />
            <div className="skeleton skeleton-pill" />
            <div className="skeleton skeleton-pill" />
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <div className="skeleton skeleton-qa" />
          <div className="skeleton skeleton-qa" />
          <div className="skeleton skeleton-qa skeleton-qa-primary" />
        </div>
      </div>

      <div className="skeleton skeleton-hero" />

      <div className="today-bento">
        <div className="skeleton skeleton-dash-card" />
        <div className="skeleton skeleton-dash-card" />
        <div className="skeleton skeleton-dash-card" />
        <div className="skeleton skeleton-dash-card" />
      </div>
    </div>
  );
}
