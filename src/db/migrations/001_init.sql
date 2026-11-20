CREATE TABLE tokens (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  label TEXT,
  created_at TEXT NOT NULL,
  last_seen_at TEXT
);

CREATE TABLE items (
  meta_id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT,
  poster TEXT,
  background TEXT,
  release_info TEXT,
  videos_json TEXT,
  fetched_at TEXT NOT NULL
);

CREATE TABLE progress (
  token_id INTEGER NOT NULL,
  video_id TEXT NOT NULL,
  meta_id TEXT NOT NULL,
  type TEXT NOT NULL,
  season INTEGER,
  episode INTEGER,
  episode_title TEXT,
  position_ms INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (token_id, video_id)
);

CREATE TABLE library_items (
  token_id INTEGER NOT NULL,
  meta_id TEXT NOT NULL,
  in_library INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (token_id, meta_id)
);

CREATE TABLE meta_marks (
  token_id INTEGER NOT NULL,
  meta_id TEXT NOT NULL,
  state TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (token_id, meta_id)
);

CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  token_id INTEGER NOT NULL,
  resource TEXT NOT NULL,
  action TEXT NOT NULL,
  type TEXT NOT NULL,
  meta_id TEXT NOT NULL,
  video_id TEXT,
  position_ms INTEGER,
  duration_ms INTEGER,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_progress_token_updated ON progress(token_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_token_created ON events(token_id, created_at);
CREATE INDEX IF NOT EXISTS idx_meta_marks_meta ON meta_marks(meta_id);
