UPDATE items SET tmdb_checked_at = NULL WHERE details_json IS NOT NULL;
