-- Separate terminal-only credentials and sessions. Existing administrator accounts remain unchanged.
CREATE TABLE IF NOT EXISTS terminal_codes (
 teacher_id TEXT PRIMARY KEY REFERENCES teachers(id) ON DELETE CASCADE,
 lookup_hash TEXT NOT NULL UNIQUE,
 password_salt TEXT NOT NULL,
 password_hash TEXT NOT NULL,
 version TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS terminal_code_sessions (
 token_hash TEXT PRIMARY KEY,
 teacher_id TEXT NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
 code_version TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS terminal_code_sessions_expiry ON terminal_code_sessions(expires_at);
