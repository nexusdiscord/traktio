ALTER TABLE items ADD COLUMN rating REAL;

CREATE TABLE app_settings (
  singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
  tmdb_api_key TEXT,
  updated_at TEXT NOT NULL
);

UPDATE items SET tmdb_checked_at = NULL;
