ALTER TABLE custom_catalogs ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE custom_catalogs ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
UPDATE custom_catalogs SET position = id;
