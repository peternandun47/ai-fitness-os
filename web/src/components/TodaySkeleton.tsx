export function TodaySkeleton() {
  return (
    <div className="trn-page tod-page">
      <div className="tod-header tod-header-skeleton">
        <div className="tod-header-main">
          <div className="skeleton" style={{ width: 220, height: 30, borderRadius: 8 }} />
          <div className="skeleton" style={{ width: 160, height: 14, marginTop: 8, borderRadius: 6 }} />
          <div style={{ display: 'flex', gap: '0.65rem', marginTop: '0.65rem' }}>
            <div className="skeleton" style={{ width: 72, height: 14, borderRadius: 6 }} />
            <div className="skeleton" style={{ width: 96, height: 14, borderRadius: 6 }} />
            <div className="skeleton" style={{ width: 80, height: 14, borderRadius: 6 }} />
          </div>
        </div>
        <div className="tod-header-actions">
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
