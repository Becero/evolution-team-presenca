-- One private, expiring invitation per existing student. No personal details or raw tokens are stored here.
CREATE TABLE IF NOT EXISTS enrollment_invites (
  student_id TEXT PRIMARY KEY NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  profile_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER
);
