import type { RunningProgressChip } from '../../lib/api';

const TONE_CLASS: Record<RunningProgressChip['tone'], string> = {
  good: 'run-chip-good',
  warn: 'run-chip-warn',
  neutral: 'run-chip-neutral',
  caution: 'run-chip-caution',
};

export function RunningInsightChips({ chips }: { chips: RunningProgressChip[] }) {
  if (!chips.length) return null;

  return (
    <div className="run-insight-chips" role="list" aria-label="Weekly progression summary">
      {chips.map((chip) => (
        <span key={chip.label} className={`run-insight-chip ${TONE_CLASS[chip.tone]}`} role="listitem">
          {chip.label}
        </span>
      ))}
    </div>
  );
}
