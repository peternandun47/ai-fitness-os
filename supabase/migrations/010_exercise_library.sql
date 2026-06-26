-- Global exercise library for LLM mapping (canonical_id on workout_exercises).

CREATE TABLE exercises (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  muscle_groups TEXT[] NOT NULL DEFAULT '{}',
  movement_pattern TEXT,
  equipment TEXT,
  fatigue_weight NUMERIC(4, 2) NOT NULL DEFAULT 1.5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE exercise_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (alias)
);

CREATE INDEX exercise_aliases_exercise_id_idx ON exercise_aliases(exercise_id);
CREATE INDEX exercise_aliases_alias_lower_idx ON exercise_aliases (lower(alias));

ALTER TABLE exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercise_aliases ENABLE ROW LEVEL SECURITY;

-- Read-only for authenticated app (reference data).
CREATE POLICY exercises_read ON exercises FOR SELECT USING (true);
CREATE POLICY exercise_aliases_read ON exercise_aliases FOR SELECT USING (true);
