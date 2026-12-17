-- Append-only application audit. No passwords, CPF, photos or facial descriptors.
CREATE TABLE IF NOT EXISTS audit_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 occurred_at INTEGER NOT NULL DEFAULT (unixepoch()),
 actor TEXT NOT NULL,
 action TEXT NOT NULL,
 subject TEXT NOT NULL DEFAULT '',
 detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS audit_log_time ON audit_log(occurred_at DESC,id DESC);
