import { Link } from 'react-router-dom';
import type { TrainingExerciseDetail } from '../../lib/api';

function exerciseQuery(ex: TrainingExerciseDetail): string {
  return ex.canonicalId || ex.name;
}

export function LiftSetList({ exercises, rawText }: { exercises: TrainingExerciseDetail[]; rawText?: string | null }) {
  return (
    <div className="trn-lifts">
      {exercises.map((ex) => (
        <div key={`${ex.name}-${ex.sets[0]?.setNumber}`} className="trn-lift-block">
          <div className="trn-lift-head">
            <Link
              to={`/workout/exercise?q=${encodeURIComponent(exerciseQuery(ex))}`}
              className="trn-lift-name trn-lift-link"
            >
              {ex.name}
            </Link>
            {ex.muscleGroups.length > 0 && (
              <span className="trn-lift-muscles">{ex.muscleGroups.join(' · ')}</span>
            )}
          </div>
          <div className="trn-set-list">
            {ex.sets.map((s) => (
              <div
                key={s.setNumber}
                className={`trn-set-pill${s.isWarmup ? ' trn-set-warmup' : ''}${s.isFailure ? ' trn-set-failure' : ''}`}
              >
                <span className="trn-set-num">{s.setNumber}</span>
                <span className="trn-set-main">
                  {s.reps != null ? `${s.reps} reps` : 'reps n/a'}
                  {s.loadKg != null ? ` @ ${s.loadKg} kg` : ''}
                </span>
                {s.rpe != null && <span className="trn-set-rpe">RPE {s.rpe}</span>}
              </div>
            ))}
          </div>
        </div>
      ))}
      {rawText && <p className="trn-raw-note">{rawText}</p>}
    </div>
  );
}
