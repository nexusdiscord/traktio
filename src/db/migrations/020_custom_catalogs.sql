CREATE TABLE custom_catalogs (
  id INTEGER PRIMARY KEY,
  token_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('movie', 'series')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (token_id, name)
);

CREATE TABLE custom_catalog_items (
  catalog_id INTEGER NOT NULL REFERENCES custom_catalogs(id) ON DELETE CASCADE,
  meta_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (catalog_id, meta_id)
);

CREATE INDEX idx_custom_catalog_items_catalog ON custom_catalog_items(catalog_id, position);
