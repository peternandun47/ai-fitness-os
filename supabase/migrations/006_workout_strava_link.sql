-- Link user-logged cardio/sport sessions to matching Strava activities
ALTER TABLE workouts
  ADD COLUMN IF NOT EXISTS strava_link_json JSONB DEFAULT NULL;
