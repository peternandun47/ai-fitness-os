type RangePreset = '7' | '30' | 'custom';

export function HistoryRangeBar({
  preset,
  onSelect,
}: {
  preset: RangePreset;
  onSelect: (p: RangePreset) => void;
}) {
  const options: Array<{ id: RangePreset; label: string }> = [
    { id: '7', label: '7 days' },
    { id: '30', label: '30 days' },
    { id: 'custom', label: 'Custom' },
  ];

  return (
    <div className="trn-segment" role="tablist" aria-label="History range">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          role="tab"
          aria-selected={preset === opt.id}
          className={`trn-segment-btn${preset === opt.id ? ' trn-segment-btn-active' : ''}`}
          onClick={() => onSelect(opt.id)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function HistoryCustomRange({
  draftFrom,
  draftTo,
  maxDate,
  onFromChange,
  onToChange,
  onApply,
}: {
  draftFrom: string;
  draftTo: string;
  maxDate: string;
  onFromChange: (v: string) => void;
  onToChange: (v: string) => void;
  onApply: () => void;
}) {
  return (
    <div className="trn-custom-range">
      <label className="trn-custom-field">
        <span>From</span>
        <input type="date" value={draftFrom} max={draftTo} onChange={(e) => onFromChange(e.target.value)} />
      </label>
      <label className="trn-custom-field">
        <span>To</span>
        <input type="date" value={draftTo} min={draftFrom} max={maxDate} onChange={(e) => onToChange(e.target.value)} />
      </label>
      <button type="button" className="ui-btn ui-btn-primary ui-btn-sm" onClick={onApply}>
        Apply
      </button>
    </div>
  );
}
