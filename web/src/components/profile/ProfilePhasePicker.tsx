import { PROFILE_PHASES } from './profile-utils';

export function ProfilePhasePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="profile-phase-grid" role="radiogroup" aria-label="Training phase">
      {PROFILE_PHASES.map((phase) => {
        const active = value === phase.value;
        return (
          <button
            key={phase.value}
            type="button"
            role="radio"
            aria-checked={active}
            className={`profile-phase-card${active ? ' is-active' : ''}`}
            onClick={() => onChange(phase.value)}
          >
            <span className="profile-phase-card-label">{phase.label}</span>
            <span className="profile-phase-card-hint">{phase.hint}</span>
          </button>
        );
      })}
    </div>
  );
}
