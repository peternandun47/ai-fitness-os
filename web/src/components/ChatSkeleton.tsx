export function ChatSkeleton() {
  return (
    <div className="coach-page coach-page-ambient">
      <div className="coach-panel">
        <div className="coach-panel-head" aria-hidden>
          <div className="skeleton" style={{ height: 28, width: 140, borderRadius: 8 }} />
        </div>
        <div className="coach-context-bar" aria-hidden>
          <div className="skeleton" style={{ height: 48, width: '100%', borderRadius: 8 }} />
        </div>
        <div className="coach-messages" style={{ padding: '1.25rem' }}>
          <div className="skeleton skeleton-bubble skeleton-bubble-coach" />
          <div className="skeleton skeleton-bubble skeleton-bubble-user" />
        </div>
        <div className="coach-footer">
          <div className="skeleton" style={{ height: 48, borderRadius: 12 }} />
        </div>
      </div>
    </div>
  );
}
