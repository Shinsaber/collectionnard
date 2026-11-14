-- Lot C des correctifs de l'audit du 2026-11-11.
--
-- Q-013 : un signalement ne survit pas à sa cible. `reports.target_id` n'a pas de clé étrangère (trois tables
-- cibles) : quand l'auteur supprimait son avis, son article ou son commentaire, ou qu'un admin supprimait l'item,
-- le signalement restait ouvert sans qu'aucune action de modération puisse le fermer, et la pastille de la file
-- ne revenait jamais à zéro. Il est désormais clos avec sa cible : `dismissed`, sans modérateur (`handled_by`
-- vide), ce qui le distingue d'un signalement classé sans suite par la modération, seul compté chez le signaleur.
CREATE FUNCTION close_target_reports() RETURNS trigger AS $$
BEGIN
    UPDATE reports SET status = 'dismissed', handled_at = now()
    WHERE target_kind = TG_ARGV[0] AND target_id = OLD.id AND status = 'open';
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- AFTER DELETE : couvre aussi les suppressions en cascade (item, compte, fil supprimé avec son avis ou son article).
CREATE TRIGGER trg_reviews_close_reports
    AFTER DELETE ON reviews FOR EACH ROW EXECUTE FUNCTION close_target_reports('review');
CREATE TRIGGER trg_item_articles_close_reports
    AFTER DELETE ON item_articles FOR EACH ROW EXECUTE FUNCTION close_target_reports('article');
CREATE TRIGGER trg_comments_close_reports
    AFTER DELETE ON comments FOR EACH ROW EXECUTE FUNCTION close_target_reports('comment');
-- Un commentaire suivi d'un autre garde sa place dans le fil (trace : `deleted_at`, texte effacé) : il n'y a
-- plus rien à modérer.
CREATE TRIGGER trg_comments_trace_close_reports
    AFTER UPDATE OF deleted_at ON comments FOR EACH ROW
    WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION close_target_reports('comment');

-- Signalements déjà orphelins.
UPDATE reports r SET status = 'dismissed', handled_at = now()
WHERE r.status = 'open' AND NOT EXISTS (
    SELECT 1 FROM reviews x WHERE r.target_kind = 'review' AND x.id = r.target_id
    UNION ALL
    SELECT 1 FROM comments x WHERE r.target_kind = 'comment' AND x.id = r.target_id AND x.deleted_at IS NULL
    UNION ALL
    SELECT 1 FROM item_articles x WHERE r.target_kind = 'article' AND x.id = r.target_id);

-- Q-019 : index des clés étrangères des phases 6 et 7 que des requêtes ou des cascades parcourent.
-- `FriendIDs` filtre `requester_id = $1 OR addressee_id = $1` pour le lecteur de la plupart des handlers.
CREATE INDEX friendships_requester ON friendships (requester_id);
-- Cadeaux reçus et remises d'un propriétaire ; cascade à la suppression d'un item.
CREATE INDEX gift_reservations_owner ON gift_reservations (owner_id, status);
CREATE INDEX gift_reservations_item ON gift_reservations (item_id);
CREATE INDEX recommendations_item ON recommendations (item_id);
CREATE INDEX comments_author ON comments (author_id);
CREATE INDEX item_articles_author ON item_articles (author_id);

---- create above / drop below ----

DROP INDEX IF EXISTS item_articles_author;
DROP INDEX IF EXISTS comments_author;
DROP INDEX IF EXISTS recommendations_item;
DROP INDEX IF EXISTS gift_reservations_item;
DROP INDEX IF EXISTS gift_reservations_owner;
DROP INDEX IF EXISTS friendships_requester;
DROP TRIGGER IF EXISTS trg_comments_trace_close_reports ON comments;
DROP TRIGGER IF EXISTS trg_comments_close_reports ON comments;
DROP TRIGGER IF EXISTS trg_item_articles_close_reports ON item_articles;
DROP TRIGGER IF EXISTS trg_reviews_close_reports ON reviews;
DROP FUNCTION IF EXISTS close_target_reports();
