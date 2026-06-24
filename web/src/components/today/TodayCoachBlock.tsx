export function TodayCoachBlock({ label, text }: { label: string; text: string }) {
  return (
    <div className="coach-block">
      <span className="coach-block-label">{label}</span>
      <p className="coach-block-text">{text}</p>
    </div>
  );
}
