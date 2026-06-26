export function TrainingSkeleton({ variant = 'daily' }: { variant?: 'daily' | 'history' }) {
  return (
    <div className="ui-page trn-page trn-page-ambient">
      <div className="trn-skeleton-header">
        <div style={{ flex: 1 }}>
          <div className="skeleton skeleton-eyebrow" />
          <div className="skeleton skeleton-title" style={{ width: 280, height: 32, marginTop: 8 }} />
          <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.65rem' }}>
            <div className="skeleton skeleton-pill" />
            <div className="skeleton skeleton-pill" />
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <div className="skeleton skeleton-qa" />
          <div className="skeleton skeleton-qa skeleton-qa-primary" />
        </div>
      </div>

      {variant === 'history' && (
        <div className="skeleton" style={{ height: 40, width: 280, borderRadius: 10 }} />
      )}

      <div
        className="skeleton trn-skeleton-block"
        style={{ minHeight: 72, borderRadius: 'var(--radius-hero)' }}
      />

      <div className="trn-top-bento">
        <div className="skeleton" style={{ height: 220, borderRadius: 'var(--radius-hero)' }} />
        <div className="skeleton" style={{ height: 260, borderRadius: 'var(--radius-hero)' }} />
      </div>

      <div className="skeleton" style={{ height: 280, borderRadius: 10 }} />

      <div className="skeleton" style={{ height: 320, borderRadius: 10 }} />
    </div>
  );
}
