UPDATE items SET tmdb_checked_at = NULL WHERE type = 'movie' AND details_json IS NOT NULL;
