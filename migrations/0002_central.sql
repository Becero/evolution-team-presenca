CREATE TABLE IF NOT EXISTS central_head (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision TEXT NOT NULL
);
INSERT OR IGNORE INTO central_head (id, revision) VALUES (1, 'new');
CREATE TABLE IF NOT EXISTS central_parts (
  part_no INTEGER PRIMARY KEY,
  revision TEXT NOT NULL,
  payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_attempts (
  scope TEXT NOT NULL,
  bucket TEXT NOT NULL,
  window_no INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY(scope, bucket, window_no)
);
CREATE INDEX IF NOT EXISTS auth_attempts_window ON auth_attempts(window_no);
