-- Version 1.0, lot 7 — Fusion de doublons (docs/phases/version-1.md).
--
-- Ancienne adresse d'un item fusionné dans un autre : sa fiche mène à celle qui l'a remplacé, et un fichier ou une
-- proposition d'avant la fusion ne le fait pas renaître. Qui a fusionné et quand se lit dans `item_history`
-- (origine `merge`). `retired_id` n'a pas de clé étrangère : l'item n'existe plus.
CREATE TABLE item_merges (
    retired_id  UUID PRIMARY KEY,
    kept_id     UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (retired_id <> kept_id)
);
CREATE INDEX idx_item_merges_kept ON item_merges (kept_id);

-- Changer d'item n'est pas modifier : un avis, un article ou un lot qui suit une fusion garde sa date de modification
-- (elle dit aussi lequel de deux avis d'un même membre est le plus récent).
DROP TRIGGER trg_reviews_updated_at ON reviews;
CREATE TRIGGER trg_reviews_updated_at
    BEFORE UPDATE ON reviews FOR EACH ROW
    WHEN (OLD.item_id = NEW.item_id) EXECUTE FUNCTION update_updated_at();
DROP TRIGGER trg_item_articles_updated_at ON item_articles;
CREATE TRIGGER trg_item_articles_updated_at
    BEFORE UPDATE ON item_articles FOR EACH ROW
    WHEN (OLD.item_id = NEW.item_id) EXECUTE FUNCTION update_updated_at();
DROP TRIGGER trg_collection_items_updated_at ON collection_items;
CREATE TRIGGER trg_collection_items_updated_at
    BEFORE UPDATE ON collection_items FOR EACH ROW
    WHEN (OLD.item_id = NEW.item_id) EXECUTE FUNCTION update_updated_at();

---- create above / drop below ----

DROP TRIGGER trg_collection_items_updated_at ON collection_items;
CREATE TRIGGER trg_collection_items_updated_at
    BEFORE UPDATE ON collection_items FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TRIGGER trg_item_articles_updated_at ON item_articles;
CREATE TRIGGER trg_item_articles_updated_at
    BEFORE UPDATE ON item_articles FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TRIGGER trg_reviews_updated_at ON reviews;
CREATE TRIGGER trg_reviews_updated_at
    BEFORE UPDATE ON reviews FOR EACH ROW EXECUTE FUNCTION update_updated_at();
DROP TABLE item_merges;
