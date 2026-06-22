-- AI Fitness OS — Initial Schema
-- Enable extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Enums
CREATE TYPE sex_type AS ENUM ('male', 'female', 'other');
CREATE TYPE unit_system_type AS ENUM ('metric', 'imperial');
CREATE TYPE phase_type AS ENUM ('recomp', 'cut', 'lean_bulk', 'maintain');
CREATE TYPE oil_usage_type AS ENUM ('low', 'medium', 'high');
CREATE TYPE weighing_pref_type AS ENUM ('raw', 'cooked', 'mixed');
CREATE TYPE roti_size_type AS ENUM ('small', 'medium', 'large');
CREATE TYPE injury_status_type AS ENUM ('active', 'healed', 'monitor');
CREATE TYPE day_type AS ENUM ('leg', 'upper', 'rest', 'sport', 'full');
CREATE TYPE log_status_type AS ENUM ('open', 'closed');
CREATE TYPE meal_type AS ENUM ('breakfast', 'lunch', 'dinner', 'snack');
CREATE TYPE log_source_type AS ENUM ('chat', 'voice', 'manual', 'healthkit', 'whoop', 'garmin');
CREATE TYPE prep_state_type AS ENUM ('raw', 'cooked');
CREATE TYPE workout_type AS ENUM ('lift', 'cardio', 'sport', 'walk');
CREATE TYPE pain_type AS ENUM ('sore', 'pain');
CREATE TYPE photo_angle_type AS ENUM ('front', 'side', 'back');
CREATE TYPE target_source_type AS ENUM ('system', 'user', 'weekly_review');
CREATE TYPE request_type AS ENUM ('activity_clearance', 'daily_plan', 'meal_rescue', 'target_change', 'nutrition_status');
CREATE TYPE wearable_source_type AS ENUM ('healthkit', 'whoop', 'garmin');

-- Users
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  locale TEXT NOT NULL DEFAULT 'en-IN',
  sex sex_type,
  birth_date DATE,
  height_cm NUMERIC(5,2),
  unit_system unit_system_type NOT NULL DEFAULT 'metric',
  onboarding_completed_at TIMESTAMPTZ,
  user_state_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE goals_phases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phase_type phase_type NOT NULL DEFAULT 'recomp',
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  target_weight_kg NUMERIC(5,2),
  target_body_fat_pct NUMERIC(4,1),
  primary_goal_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_profile_constraints (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  diet_type TEXT DEFAULT 'mixed',
  allergies TEXT[] DEFAULT '{}',
  typical_oil_usage oil_usage_type NOT NULL DEFAULT 'medium',
  weighing_preference weighing_pref_type NOT NULL DEFAULT 'cooked',
  default_roti_size roti_size_type NOT NULL DEFAULT 'medium',
  coaching_tone TEXT DEFAULT 'direct',
  sports TEXT[] DEFAULT '{}',
  base_calories_kcal INTEGER,
  base_protein_g INTEGER,
  leg_day_calorie_bump INTEGER NOT NULL DEFAULT 200,
  dal_thickness TEXT DEFAULT 'medium',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE injuries_constraints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body_area TEXT NOT NULL,
  status injury_status_type NOT NULL DEFAULT 'active',
  severity_max INTEGER CHECK (severity_max BETWEEN 0 AND 10),
  pain_threshold_block INTEGER DEFAULT 4 CHECK (pain_threshold_block BETWEEN 0 AND 10),
  description TEXT,
  restricted_movements TEXT[] DEFAULT '{}',
  restricted_activities TEXT[] DEFAULT '{}',
  start_date DATE DEFAULT CURRENT_DATE,
  expected_end_date DATE,
  notes TEXT,
  source TEXT DEFAULT 'user',
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE planned_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  effective_date DATE NOT NULL,
  day_type day_type NOT NULL DEFAULT 'rest',
  calories_kcal INTEGER NOT NULL,
  protein_g INTEGER NOT NULL,
  carbs_g INTEGER,
  fat_g INTEGER,
  calorie_range_min INTEGER,
  calorie_range_max INTEGER,
  reason TEXT,
  source target_source_type NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, effective_date, day_type)
);

CREATE TABLE daily_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  day_type day_type DEFAULT 'rest',
  status log_status_type NOT NULL DEFAULT 'open',
  morning_weight_kg NUMERIC(5,2),
  sleep_hours_manual NUMERIC(4,2),
  energy_1_10 INTEGER CHECK (energy_1_10 BETWEEN 1 AND 10),
  stress_1_10 INTEGER CHECK (stress_1_10 BETWEEN 1 AND 10),
  illness_flag BOOLEAN DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, log_date)
);

CREATE TABLE nutrition_food_database (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  name_aliases TEXT[] DEFAULT '{}',
  region_tags TEXT[] DEFAULT '{indian}',
  category TEXT NOT NULL,
  default_unit TEXT NOT NULL DEFAULT 'g',
  prep_states_json JSONB NOT NULL DEFAULT '{}',
  yield_factor_raw_to_cooked NUMERIC(4,2),
  default_portions_json JSONB DEFAULT '{}',
  source TEXT DEFAULT 'seed',
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_food_name ON nutrition_food_database USING gin (to_tsvector('english', name));
CREATE INDEX idx_food_aliases ON nutrition_food_database USING gin (name_aliases);

CREATE TABLE user_food_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  alias_text TEXT NOT NULL,
  mapped_food_id UUID REFERENCES nutrition_food_database(id),
  default_portion_json JSONB DEFAULT '{}',
  macro_override_json JSONB,
  times_used INTEGER NOT NULL DEFAULT 0,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, alias_text)
);

CREATE TABLE meals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  daily_log_id UUID NOT NULL REFERENCES daily_logs(id) ON DELETE CASCADE,
  meal_type meal_type NOT NULL,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  raw_input_text TEXT,
  source log_source_type NOT NULL DEFAULT 'chat',
  confidence NUMERIC(3,2) CHECK (confidence BETWEEN 0 AND 1),
  assumptions_json JSONB DEFAULT '[]',
  calories_best NUMERIC(8,2) DEFAULT 0,
  calories_min NUMERIC(8,2) DEFAULT 0,
  calories_max NUMERIC(8,2) DEFAULT 0,
  protein_best NUMERIC(8,2) DEFAULT 0,
  protein_min NUMERIC(8,2) DEFAULT 0,
  protein_max NUMERIC(8,2) DEFAULT 0,
  fat_best NUMERIC(8,2) DEFAULT 0,
  carbs_best NUMERIC(8,2) DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE meal_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meal_id UUID NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
  food_id UUID REFERENCES nutrition_food_database(id),
  user_food_alias_id UUID REFERENCES user_food_aliases(id),
  display_name TEXT NOT NULL,
  quantity NUMERIC(10,2) NOT NULL,
  unit TEXT NOT NULL DEFAULT 'g',
  prep_state prep_state_type DEFAULT 'cooked',
  calories_best NUMERIC(8,2) DEFAULT 0,
  protein_best NUMERIC(8,2) DEFAULT 0,
  fat_best NUMERIC(8,2) DEFAULT 0,
  carbs_best NUMERIC(8,2) DEFAULT 0,
  range_json JSONB DEFAULT '{}',
  confidence NUMERIC(3,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE workouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  daily_log_id UUID NOT NULL REFERENCES daily_logs(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  duration_min INTEGER,
  workout_type workout_type NOT NULL DEFAULT 'lift',
  raw_input_text TEXT,
  source log_source_type NOT NULL DEFAULT 'chat',
  total_volume_kg NUMERIC(12,2) DEFAULT 0,
  fatigue_score NUMERIC(4,2) DEFAULT 0,
  muscle_groups_json JSONB DEFAULT '{}',
  rpe_session_avg NUMERIC(3,1),
  tags TEXT[] DEFAULT '{}',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE workout_exercises (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id UUID NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  exercise_name TEXT NOT NULL,
  exercise_canonical_id TEXT,
  muscle_groups TEXT[] DEFAULT '{}',
  order_index INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_exercise_id UUID NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
  set_number INTEGER NOT NULL,
  reps INTEGER,
  load_kg NUMERIC(8,2),
  rpe NUMERIC(3,1),
  is_warmup BOOLEAN DEFAULT FALSE,
  is_failure BOOLEAN DEFAULT FALSE,
  is_drop_set BOOLEAN DEFAULT FALSE,
  side TEXT CHECK (side IN ('left', 'right', 'both') OR side IS NULL),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE soreness_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  daily_log_id UUID NOT NULL REFERENCES daily_logs(id) ON DELETE CASCADE,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  muscle_group TEXT NOT NULL,
  soreness_0_10 INTEGER NOT NULL CHECK (soreness_0_10 BETWEEN 0 AND 10),
  pain_vs_soreness pain_type NOT NULL DEFAULT 'sore',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE bodyweight_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  weight_kg NUMERIC(5,2) NOT NULL,
  source log_source_type NOT NULL DEFAULT 'manual',
  is_fasted BOOLEAN DEFAULT FALSE,
  seven_day_avg_kg NUMERIC(5,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE body_photo_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  photo_url TEXT NOT NULL,
  angle photo_angle_type NOT NULL DEFAULT 'front',
  weight_at_capture_kg NUMERIC(5,2),
  lighting_quality TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE wearable_daily_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  metric_date DATE NOT NULL,
  source wearable_source_type NOT NULL DEFAULT 'healthkit',
  steps INTEGER,
  resting_hr INTEGER,
  hrv_ms NUMERIC(6,2),
  sleep_min INTEGER,
  sleep_score NUMERIC(5,2),
  recovery_score NUMERIC(5,2),
  strain_score NUMERIC(5,2),
  active_calories INTEGER,
  hrv_vs_baseline_pct NUMERIC(6,2),
  recovery_band TEXT,
  workouts_imported_json JSONB DEFAULT '[]',
  raw_payload_json JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, metric_date, source)
);

CREATE TABLE decisions_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  daily_log_id UUID REFERENCES daily_logs(id) ON DELETE SET NULL,
  request_type request_type NOT NULL,
  user_query TEXT,
  context_snapshot_json JSONB NOT NULL DEFAULT '{}',
  rules_fired TEXT[] DEFAULT '{}',
  recommendation_json JSONB NOT NULL DEFAULT '{}',
  reasoning_summary TEXT,
  confidence NUMERIC(3,2),
  model_version TEXT,
  user_accepted BOOLEAN,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE weekly_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start_date DATE NOT NULL,
  metrics_json JSONB NOT NULL DEFAULT '{}',
  summary_text TEXT,
  adjustments_json JSONB DEFAULT '{}',
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, week_start_date)
);

CREATE TABLE chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  metadata_json JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_daily_logs_user_date ON daily_logs(user_id, log_date DESC);
CREATE INDEX idx_meals_daily_log ON meals(daily_log_id);
CREATE INDEX idx_workouts_user ON workouts(user_id, started_at DESC);
CREATE INDEX idx_soreness_daily ON soreness_logs(daily_log_id);
CREATE INDEX idx_bodyweight_user ON bodyweight_logs(user_id, logged_at DESC);
CREATE INDEX idx_wearable_user_date ON wearable_daily_metrics(user_id, metric_date DESC);
CREATE INDEX idx_decisions_user ON decisions_recommendations(user_id, created_at DESC);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER goals_phases_updated_at BEFORE UPDATE ON goals_phases FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER profile_updated_at BEFORE UPDATE ON user_profile_constraints FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER injuries_updated_at BEFORE UPDATE ON injuries_constraints FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER planned_targets_updated_at BEFORE UPDATE ON planned_targets FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER daily_logs_updated_at BEFORE UPDATE ON daily_logs FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER meals_updated_at BEFORE UPDATE ON meals FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER workouts_updated_at BEFORE UPDATE ON workouts FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER wearable_updated_at BEFORE UPDATE ON wearable_daily_metrics FOR EACH ROW EXECUTE FUNCTION update_updated_at();
