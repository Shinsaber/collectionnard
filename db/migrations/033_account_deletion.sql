-- Migration 033 : suppression du compte (Phase 8, lot 2 — docs/phases/ouverture-publique.md, décisions 5 et 6).
--
-- 1. Supprimer un compte emporte ses collections, et avec elles leurs lots, prêts, liens de partage et types acceptés.
-- 2. Compte « membre supprimé » (`users.ghost`, un seul) : il reçoit les avis, commentaires, articles et réactions
--    qu'un membre choisit d'anonymiser, les traces des commentaires qu'il efface et ses signalements. Sans e-mail
--    réel ni mot de passe utilisable, profil privé : la logique de confidentialité ne le nomme jamais. Tous les
--    membres supprimés le partagent : rien ne relie entre elles les contributions d'une même personne. Créé par le
--    serveur à la première suppression, jamais par une migration.
-- 3. Un avis anonymisé échappe à l'unicité (membre, item) : plusieurs membres supprimés ont pu noter le même item.
-- 4. Identifiants d'un compte fermé, gardés un an (LCEN, décision 6 ; purge au lot 3), sans clé étrangère : le compte
--    n'existe plus.
-- 5. Index des clés étrangères vers `users` que supprimer un compte parcourt (constat Q-019, « à indexer avec elle »).
ALTER TABLE collections DROP CONSTRAINT collections_user_id_fkey;
ALTER TABLE collections ADD CONSTRAINT collections_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE users ADD COLUMN ghost BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX users_one_ghost ON users (ghost) WHERE ghost;

ALTER TABLE reviews ADD COLUMN anonymized BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE reviews DROP CONSTRAINT reviews_user_id_item_id_key;
CREATE UNIQUE INDEX reviews_user_item ON reviews (user_id, item_id) WHERE NOT anonymized;
-- La clé du membre garde un index entier : l'unicité partielle ne sert pas à la suppression d'un compte.
CREATE INDEX idx_reviews_user ON reviews (user_id);

CREATE TABLE closed_accounts (
    user_id           UUID PRIMARY KEY,
    username          VARCHAR(100) NOT NULL,
    email             VARCHAR(255) NOT NULL,
    created_at        TIMESTAMPTZ  NOT NULL,
    terms_version     INTEGER,
    terms_accepted_at TIMESTAMPTZ,
    closed_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    closed_by_admin   BOOLEAN      NOT NULL DEFAULT false
);
CREATE INDEX idx_closed_accounts_closed_at ON closed_accounts (closed_at);

CREATE INDEX idx_comments_hidden_by ON comments (hidden_by) WHERE hidden_by IS NOT NULL;
CREATE INDEX idx_invitations_used_by ON invitations (used_by) WHERE used_by IS NOT NULL;
CREATE INDEX idx_item_articles_hidden_by ON item_articles (hidden_by) WHERE hidden_by IS NOT NULL;
CREATE INDEX idx_item_articles_reviewed_by ON item_articles (reviewed_by) WHERE reviewed_by IS NOT NULL;
CREATE INDEX idx_moderation_log_moderator ON moderation_log (moderator_id) WHERE moderator_id IS NOT NULL;
CREATE INDEX idx_password_resets_created_by ON password_resets (created_by) WHERE created_by IS NOT NULL;
CREATE INDEX idx_proposal_comments_author ON proposal_comments (author_id);
CREATE INDEX idx_proposals_reviewer ON proposals (reviewer_id) WHERE reviewer_id IS NOT NULL;
CREATE INDEX idx_relation_history_user ON relation_history (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_reports_handled_by ON reports (handled_by) WHERE handled_by IS NOT NULL;
CREATE INDEX idx_review_reactions_user ON review_reactions (user_id);
CREATE INDEX idx_reviews_hidden_by ON reviews (hidden_by) WHERE hidden_by IS NOT NULL;

---- create above / drop below ----

DROP INDEX idx_reviews_hidden_by;
DROP INDEX idx_review_reactions_user;
DROP INDEX idx_reports_handled_by;
DROP INDEX idx_relation_history_user;
DROP INDEX idx_proposals_reviewer;
DROP INDEX idx_proposal_comments_author;
DROP INDEX idx_password_resets_created_by;
DROP INDEX idx_moderation_log_moderator;
DROP INDEX idx_item_articles_reviewed_by;
DROP INDEX idx_item_articles_hidden_by;
DROP INDEX idx_invitations_used_by;
DROP INDEX idx_comments_hidden_by;
DROP TABLE closed_accounts;
DELETE FROM reviews WHERE anonymized;
DROP INDEX idx_reviews_user;
DROP INDEX reviews_user_item;
ALTER TABLE reviews ADD CONSTRAINT reviews_user_id_item_id_key UNIQUE (user_id, item_id);
ALTER TABLE reviews DROP COLUMN anonymized;
DROP INDEX users_one_ghost;
ALTER TABLE users DROP COLUMN ghost;
ALTER TABLE collections DROP CONSTRAINT collections_user_id_fkey;
ALTER TABLE collections ADD CONSTRAINT collections_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id);
