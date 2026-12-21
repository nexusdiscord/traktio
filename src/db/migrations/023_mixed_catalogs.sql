ALTER TABLE custom_catalog_items ADD COLUMN type TEXT NOT NULL DEFAULT 'movie' CHECK (type IN ('movie', 'series'));
UPDATE custom_catalog_items SET type = (SELECT c.type FROM custom_catalogs c WHERE c.id = custom_catalog_items.catalog_id);
ALTER TABLE custom_catalogs DROP COLUMN type;
