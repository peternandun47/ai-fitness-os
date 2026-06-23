export function ChatSkeleton() {
  return (
    <div className="coach-page">
      <div className="coach-header">
        <div className="skeleton skeleton-coach-title" />
        <div className="skeleton skeleton-coach-context" />
      </div>
      <div className="coach-panel skeleton-coach-panel">
        <div className="coach-messages">
          <div className="skeleton skeleton-bubble skeleton-bubble-coach" />
          <div className="skeleton skeleton-bubble skeleton-bubble-user" />
          <div className="skeleton skeleton-bubble skeleton-bubble-coach" />
        </div>
      </div>
    </div>
  );
}
