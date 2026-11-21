-- Migration 037 : signaler un profil (Phase 8, lot 4c ; décision du mainteneur du 2026-11-21 : mise à l'écart
-- réversible).
--
-- 1. Un profil se signale et se conteste comme un avis (`profile`, cible = le compte).
-- 2. `hidden_profiles` : le nom affiché, la présentation et l'avatar d'un profil masqué, mis à l'écart de `users`
--    (vidés là, ils ne se lisent plus nulle part pour les autres) ; son titulaire les voit et les modifie toujours,
--    ses modifications allant à cette copie ; rétablir le profil les remet en place. Le nom d'utilisateur ne se
--    masque pas : un nom inacceptable mène à la désactivation du compte. Supprimée avec le compte.
-- 3. Un signalement de profil se ferme avec le compte, comme celui d'un avis avec l'avis (migration 029).
ALTER TABLE reports DROP CONSTRAINT reports_target_kind_check;
ALTER TABLE reports ADD CONSTRAINT reports_target_kind_check
    CHECK (target_kind IN ('review', 'comment', 'article', 'profile'));
ALTER TABLE moderation_appeals DROP CONSTRAINT moderation_appeals_target_kind_check;
ALTER TABLE moderation_appeals ADD CONSTRAINT moderation_appeals_target_kind_check
    CHECK (target_kind IN ('review', 'comment', 'article', 'profile'));

CREATE TABLE hidden_profiles (
    user_id       UUID         PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    display_name  VARCHAR(100),
    bio           TEXT,
    avatar        VARCHAR(255),
    hidden_by     UUID         REFERENCES users(id) ON DELETE SET NULL,
    hidden_reason TEXT         NOT NULL,
    hidden_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_hidden_profiles_hidden_by ON hidden_profiles (hidden_by) WHERE hidden_by IS NOT NULL;

CREATE TRIGGER trg_users_close_reports
    AFTER DELETE ON users FOR EACH ROW EXECUTE FUNCTION close_target_reports('profile');

---- create above / drop below ----

DROP TRIGGER trg_users_close_reports ON users;
UPDATE users u SET display_name = h.display_name, bio = h.bio, avatar = h.avatar
    FROM hidden_profiles h WHERE h.user_id = u.id;
DROP TABLE hidden_profiles;
DELETE FROM moderation_appeals WHERE target_kind = 'profile';
DELETE FROM reports WHERE target_kind = 'profile';
ALTER TABLE moderation_appeals DROP CONSTRAINT moderation_appeals_target_kind_check;
ALTER TABLE moderation_appeals ADD CONSTRAINT moderation_appeals_target_kind_check
    CHECK (target_kind IN ('review', 'comment', 'article'));
ALTER TABLE reports DROP CONSTRAINT reports_target_kind_check;
ALTER TABLE reports ADD CONSTRAINT reports_target_kind_check CHECK (target_kind IN ('review', 'comment', 'article'));
