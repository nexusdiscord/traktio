CREATE TABLE series_follows (
  token_id INTEGER NOT NULL,
  meta_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('followed', 'unfollowed')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (token_id, meta_id)
);
