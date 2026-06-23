-- Coach memory: preferences, weekly thread, open loops (rolling summary stays on users.user_state_summary)
CREATE TABLE IF NOT EXISTS coach_user_memory (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  preferences_json JSONB NOT NULL DEFAULT '[]',
  weekly_thread_json JSONB NOT NULL DEFAULT '{"carryForward":[],"openLoops":[],"lastWeekStart":null}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER coach_memory_updated_at
  BEFORE UPDATE ON coach_user_memory
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
