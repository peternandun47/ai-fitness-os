export function TodaySkeleton() {
  return (
    <div className="trn-page tod-page">
      <div className="trn-skeleton-header">
        <div style={{ flex: 1 }}>
          <div className="skeleton skeleton-eyebrow" />
          <div className="skeleton skeleton-title" style={{ width: 240, height: 28, marginTop: 6 }} />
          <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.5rem' }}>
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

      <div className="tod-above-fold">
        <div className="skeleton tod-skeleton-hero" />
        <div className="skeleton tod-skeleton-brief" />
      </div>

      <div className="tod-bleed">
        <div className="tod-tri-grid">
          <div className="skeleton skeleton-ui-panel" style={{ minHeight: 380 }} />
          <div className="skeleton skeleton-ui-panel" style={{ minHeight: 380 }} />
          <div className="skeleton skeleton-ui-panel" style={{ minHeight: 320 }} />
        </div>
      </div>
    </div>
  );
}
