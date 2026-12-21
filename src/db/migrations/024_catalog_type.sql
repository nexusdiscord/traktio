ALTER TABLE custom_catalogs ADD COLUMN type TEXT NOT NULL DEFAULT 'movie' CHECK (type IN ('movie', 'series'));

UPDATE custom_catalogs SET type = (
  SELECT i.type FROM custom_catalog_items i
  WHERE i.catalog_id = custom_catalogs.id
  ORDER BY i.position ASC, i.added_at ASC
  LIMIT 1
) WHERE EXISTS (SELECT 1 FROM custom_catalog_items i WHERE i.catalog_id = custom_catalogs.id);

DELETE FROM custom_catalog_items
WHERE type <> (SELECT c.type FROM custom_catalogs c WHERE c.id = custom_catalog_items.catalog_id);

ALTER TABLE custom_catalog_items DROP COLUMN type;
