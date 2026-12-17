-- Additive migration. Existing encrypted snapshot and accounts are unchanged.
CREATE TABLE IF NOT EXISTS legacy_terminal_key (
  id INTEGER PRIMARY KEY CHECK (id=1),
  salt TEXT NOT NULL,
  iv TEXT NOT NULL,
  wrapped_key TEXT NOT NULL
);
