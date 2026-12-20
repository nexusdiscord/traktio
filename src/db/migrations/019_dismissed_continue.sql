CREATE TABLE dismissed_continue (
  token_id INTEGER NOT NULL,
  meta_id TEXT NOT NULL,
  dismissed_at TEXT NOT NULL,
  PRIMARY KEY (token_id, meta_id)
);
