-- Migration 044 : regroupement par défaut d'une collection (version 1.0, lot 6, docs/phases/version-1.md).
--
-- `group_by` : type d'item des parents par lesquels la collection se regroupe à l'ouverture (éditions, saisons,
-- univers…), au travers des relations de composition (`x-completeness`). NULL = liste simple.
ALTER TABLE collections ADD COLUMN group_by UUID REFERENCES item_types(id) ON DELETE SET NULL;
CREATE INDEX idx_collections_group_by ON collections (group_by);

---- create above / drop below ----

ALTER TABLE collections DROP COLUMN group_by;
