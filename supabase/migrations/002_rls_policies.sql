-- Row Level Security policies
-- In production, auth.uid() maps to users.id via Supabase Auth or custom JWT

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE goals_phases ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profile_constraints ENABLE ROW LEVEL SECURITY;
ALTER TABLE injuries_constraints ENABLE ROW LEVEL SECURITY;
ALTER TABLE planned_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE meals ENABLE ROW LEVEL SECURITY;
ALTER TABLE meal_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_food_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE workouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE soreness_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE bodyweight_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE body_photo_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE wearable_daily_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE decisions_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE weekly_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

-- nutrition_food_database is global read-only for authenticated users
ALTER TABLE nutrition_food_database ENABLE ROW LEVEL SECURITY;

-- Helper: current user id from JWT claim (Supabase compatible)
CREATE OR REPLACE FUNCTION auth_user_id() RETURNS UUID AS $$
  SELECT NULLIF(current_setting('app.current_user_id', TRUE), '')::UUID;
$$ LANGUAGE sql STABLE;

-- Users: own row only
CREATE POLICY users_select ON users FOR SELECT USING (id = auth_user_id());
CREATE POLICY users_update ON users FOR UPDATE USING (id = auth_user_id());

-- Generic user-owned tables
CREATE POLICY goals_phases_all ON goals_phases FOR ALL USING (user_id = auth_user_id());
CREATE POLICY profile_all ON user_profile_constraints FOR ALL USING (user_id = auth_user_id());
CREATE POLICY injuries_all ON injuries_constraints FOR ALL USING (user_id = auth_user_id());
CREATE POLICY targets_all ON planned_targets FOR ALL USING (user_id = auth_user_id());
CREATE POLICY daily_logs_all ON daily_logs FOR ALL USING (user_id = auth_user_id());
CREATE POLICY meals_all ON meals FOR ALL USING (user_id = auth_user_id());
CREATE POLICY aliases_all ON user_food_aliases FOR ALL USING (user_id = auth_user_id());
CREATE POLICY workouts_all ON workouts FOR ALL USING (user_id = auth_user_id());
CREATE POLICY soreness_all ON soreness_logs FOR ALL USING (user_id = auth_user_id());
CREATE POLICY bodyweight_all ON bodyweight_logs FOR ALL USING (user_id = auth_user_id());
CREATE POLICY photos_all ON body_photo_logs FOR ALL USING (user_id = auth_user_id());
CREATE POLICY wearable_all ON wearable_daily_metrics FOR ALL USING (user_id = auth_user_id());
CREATE POLICY decisions_all ON decisions_recommendations FOR ALL USING (user_id = auth_user_id());
CREATE POLICY reviews_all ON weekly_reviews FOR ALL USING (user_id = auth_user_id());
CREATE POLICY chat_all ON chat_messages FOR ALL USING (user_id = auth_user_id());

-- meal_items via meal ownership
CREATE POLICY meal_items_all ON meal_items FOR ALL USING (
  EXISTS (SELECT 1 FROM meals m WHERE m.id = meal_items.meal_id AND m.user_id = auth_user_id())
);

-- workout exercises and sets via workout ownership
CREATE POLICY workout_exercises_all ON workout_exercises FOR ALL USING (
  EXISTS (SELECT 1 FROM workouts w WHERE w.id = workout_exercises.workout_id AND w.user_id = auth_user_id())
);

CREATE POLICY sets_all ON sets FOR ALL USING (
  EXISTS (
    SELECT 1 FROM workout_exercises we
    JOIN workouts w ON w.id = we.workout_id
    WHERE we.id = sets.workout_exercise_id AND w.user_id = auth_user_id()
  )
);

-- Global food DB: read for all authenticated
CREATE POLICY food_read ON nutrition_food_database FOR SELECT USING (auth_user_id() IS NOT NULL);

-- Service role bypass for migrations/seeds (set app.current_user_id or use superuser)
