export function ChatSkeleton() {
  return (
    <div className="coach-page coach-page-ambient">
      <div className="coach-panel coach-panel-chat-only">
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
