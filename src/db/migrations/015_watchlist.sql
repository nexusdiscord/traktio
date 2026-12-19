CREATE TABLE watchlist_items (
  token_id INTEGER NOT NULL,
  meta_id TEXT NOT NULL,
  type TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (token_id, meta_id)
);
