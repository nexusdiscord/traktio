ALTER TABLE items ADD COLUMN tmdb_id INTEGER;
CREATE INDEX idx_items_tmdb_id ON items(tmdb_id);
