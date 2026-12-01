ALTER TABLE progress ADD COLUMN progress_percent REAL;

CREATE TABLE trakt_account (
  singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
  username TEXT NOT NULL,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_attempt_at TEXT,
  last_synced_at TEXT,
  last_error TEXT,
  imported_count INTEGER NOT NULL DEFAULT 0,
  updated_count INTEGER NOT NULL DEFAULT 0,
  unchanged_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0
);
