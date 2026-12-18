ALTER TABLE items ADD COLUMN details_json TEXT;

UPDATE items SET tmdb_checked_at = NULL;
