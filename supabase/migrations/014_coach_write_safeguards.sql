CREATE TABLE coach_write_requests (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  response_json JSONB,
  PRIMARY KEY (user_id, request_key)
);

CREATE TABLE pending_diary_changes (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  log_date DATE NOT NULL,
  meal_snapshot JSONB NOT NULL,
  change_json JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '15 minutes',
  PRIMARY KEY (user_id, code)
);

ALTER TABLE coach_write_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE pending_diary_changes ENABLE ROW LEVEL SECURITY;
CREATE POLICY coach_write_requests_owner ON coach_write_requests
  FOR ALL USING (user_id = auth_user_id());
CREATE POLICY pending_diary_changes_owner ON pending_diary_changes
  FOR ALL USING (user_id = auth_user_id());

ALTER TABLE weekly_reviews ADD COLUMN approved_calories_kcal INTEGER;
