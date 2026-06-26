-- User-defined exercises (merged with global library at runtime).

CREATE TABLE user_custom_exercises (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  muscle_groups TEXT[] NOT NULL DEFAULT '{}',
  movement_pattern TEXT,
  equipment TEXT,
  fatigue_weight NUMERIC(4, 2) NOT NULL DEFAULT 1.5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX user_custom_exercises_user_id_lower_name_idx
  ON user_custom_exercises (user_id, lower(name));

CREATE TABLE user_exercise_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES user_custom_exercises(id) ON DELETE CASCADE,
  alias TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, alias)
);

CREATE INDEX user_custom_exercises_user_id_idx ON user_custom_exercises(user_id);
CREATE INDEX user_exercise_aliases_user_id_idx ON user_exercise_aliases(user_id);
CREATE INDEX user_exercise_aliases_alias_lower_idx ON user_exercise_aliases (lower(alias));

ALTER TABLE user_custom_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_exercise_aliases ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_custom_exercises_all ON user_custom_exercises
  FOR ALL USING (user_id = auth_user_id());
CREATE POLICY user_exercise_aliases_all ON user_exercise_aliases
  FOR ALL USING (user_id = auth_user_id());
