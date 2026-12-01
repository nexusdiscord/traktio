UPDATE items
SET tmdb_checked_at = NULL
WHERE type = 'series'
  AND tmdb_checked_at IS NOT NULL
  AND (
    videos_json IS NULL
    OR instr(videos_json, '"stillUrl"') = 0
  );
