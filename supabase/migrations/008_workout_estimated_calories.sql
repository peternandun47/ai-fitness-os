-- Manual / estimated activity calories when WHOOP or Strava have no burn (e.g. logged strength session).
ALTER TABLE workouts
  ADD COLUMN IF NOT EXISTS estimated_calories_kcal INTEGER;

COMMENT ON COLUMN workouts.estimated_calories_kcal IS 'Athlete or coach estimated burn when wearable calories are unavailable.';
