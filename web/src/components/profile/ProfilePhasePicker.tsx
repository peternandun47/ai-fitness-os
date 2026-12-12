import { useId } from 'react';
import { PROFILE_PHASES } from './profile-utils';

export function ProfilePhasePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const name = useId();
  return (
    <div className="profile-phase-grid" role="radiogroup" aria-label="Training phase">
      {PROFILE_PHASES.map((phase) => {
        const active = value === phase.value;
        return (
          <label
            key={phase.value}
            className={`profile-phase-card${active ? ' is-active' : ''}`}
          >
            <input className="sr-only" type="radio" name={name} checked={active}
              onChange={() => onChange(phase.value)} />
            <span className="profile-phase-card-label">{phase.label}</span>
            <span className="profile-phase-card-hint">{phase.hint}</span>
          </label>
        );
      })}
    </div>
  );
}
