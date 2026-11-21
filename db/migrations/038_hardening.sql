-- Migration 038 : durcissement avant l'ouverture (audit 2026-11-11, Phase 8 lot 5).
--
-- 1. Journal de modération en ajout seul, gardé par la base et non par le seul code : ni modifié ni supprimé, sauf
--    - quand un compte est supprimé, la clé étrangère met à NULL `target_author_id` ou `moderator_id`, rien d'autre ;
--    - la purge de RunRetention (deux ans, décision 7), qui l'annonce par le réglage de transaction `colec.retention`.
-- 2. `uploads` : les images qu'un compte a envoyées, et leur taille, pour son plafond cumulé (UPLOAD_STORAGE_QUOTA,
--    décision du mainteneur du 2026-11-21). Une image déjà stockée (même contenu) ne compte pas une seconde fois ; les
--    images envoyées avant cette migration ne comptent pas. Les lignes partent avec le compte, les fichiers restent
--    tant qu'une fiche, un profil ou une proposition les nomme ; la purge des images inutilisées efface les deux.
CREATE FUNCTION moderation_log_append_only() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'TRUNCATE' THEN
        RAISE EXCEPTION 'moderation_log is append-only';
    END IF;
    IF TG_OP = 'DELETE' THEN
        IF current_setting('colec.retention', true) = 'on' THEN
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'moderation_log is append-only';
    END IF;
    IF (NEW.target_author_id IS NULL OR NEW.target_author_id = OLD.target_author_id)
        AND (NEW.moderator_id IS NULL OR NEW.moderator_id = OLD.moderator_id)
        AND (NEW.id, NEW.action, NEW.target_kind, NEW.target_id, NEW.reason, NEW.excerpt, NEW.ground, NEW.created_at)
            IS NOT DISTINCT FROM
            (OLD.id, OLD.action, OLD.target_kind, OLD.target_id, OLD.reason, OLD.excerpt, OLD.ground, OLD.created_at)
    THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'moderation_log is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_moderation_log_append_only
    BEFORE UPDATE OR DELETE ON moderation_log FOR EACH ROW EXECUTE FUNCTION moderation_log_append_only();
CREATE TRIGGER trg_moderation_log_no_truncate
    BEFORE TRUNCATE ON moderation_log FOR EACH STATEMENT EXECUTE FUNCTION moderation_log_append_only();

CREATE TABLE uploads (
    user_id    UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       VARCHAR(255) NOT NULL,
    size       BIGINT       NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, name)
);
CREATE INDEX idx_uploads_name ON uploads (name);

---- create above / drop below ----

DROP TABLE uploads;
DROP TRIGGER trg_moderation_log_no_truncate ON moderation_log;
DROP TRIGGER trg_moderation_log_append_only ON moderation_log;
DROP FUNCTION moderation_log_append_only();
