-- One private group link and encrypted submissions awaiting review.
CREATE TABLE IF NOT EXISTS group_enrollment_link (
 id INTEGER PRIMARY KEY CHECK(id=1),
 token_hash TEXT NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS group_enrollment_submissions (
 id TEXT PRIMARY KEY,
 student_id TEXT NOT NULL,
 profile_hash TEXT NOT NULL,
 group_hash TEXT NOT NULL,
 received_at INTEGER NOT NULL DEFAULT (unixepoch()),
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
 payload TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS group_enrollment_one_pending ON group_enrollment_submissions(student_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS group_enrollment_status ON group_enrollment_submissions(status,received_at);
