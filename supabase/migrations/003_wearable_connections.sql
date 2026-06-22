-- OAuth CSRF state (short-lived)
CREATE TABLE oauth_states (
  state TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  redirect_path TEXT NOT NULL DEFAULT '/onboarding',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_oauth_states_expires ON oauth_states(expires_at);

-- Encrypted wearable OAuth tokens (server-side only)
CREATE TABLE wearable_connections (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider wearable_source_type NOT NULL,
  external_user_id TEXT,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT,
  token_expires_at TIMESTAMPTZ,
  scopes TEXT[] DEFAULT '{}',
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_sync_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, provider)
);

CREATE TRIGGER wearable_connections_updated_at
  BEFORE UPDATE ON wearable_connections
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
