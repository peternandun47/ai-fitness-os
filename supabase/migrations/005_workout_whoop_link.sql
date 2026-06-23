-- Link user-logged strength sessions to matching WHOOP workout records
ALTER TABLE workouts
  ADD COLUMN IF NOT EXISTS whoop_link_json JSONB DEFAULT NULL;
