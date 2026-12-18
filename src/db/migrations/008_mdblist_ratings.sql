ALTER TABLE items ADD COLUMN scores_json TEXT;
ALTER TABLE items ADD COLUMN mdblist_checked_at TEXT;
ALTER TABLE app_settings ADD COLUMN mdblist_api_key TEXT;

UPDATE items SET tmdb_checked_at = NULL;
