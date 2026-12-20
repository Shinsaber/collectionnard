-- Migration 036 : exposé des motifs et recours (Phase 8, lot 4b ; règlement (UE) 2022/2065, art. 17 et 20).
--
-- 1. `moderation_log.ground` : fondement d'un masquage, une règle des conditions d'utilisation (`terms`) ou un
--    contenu illicite (`illegal`), donné à l'auteur avec le motif. NULL pour les autres actions et pour les entrées
--    antérieures.
-- 2. `users.disabled_reason` : motif d'une désactivation, montré au titulaire du compte à la connexion, une fois son
--    mot de passe vérifié.
-- 3. `moderation_appeals` : contestation d'un masquage par l'auteur du contenu. Une seule ouverte par contenu ; elle
--    est décidée par un autre modérateur que celui qui a masqué, ou par un admin. Rétablir le contenu la clôt.
--    Supprimée avec le compte de son auteur ; purgée deux ans après sa décision, comme le journal (RunRetention).
ALTER TABLE moderation_log ADD COLUMN ground VARCHAR(20) CHECK (ground IN ('terms', 'illegal'));

ALTER TABLE users ADD COLUMN disabled_reason TEXT;

CREATE TABLE moderation_appeals (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_kind  VARCHAR(20) NOT NULL CHECK (target_kind IN ('review', 'comment', 'article')),
    target_id    UUID        NOT NULL,
    author_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message      TEXT        NOT NULL,
    status       VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'overturned')),
    decision     TEXT,
    decided_by   UUID        REFERENCES users(id) ON DELETE SET NULL,
    decided_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX moderation_appeals_open_once ON moderation_appeals (target_kind, target_id) WHERE status = 'open';
CREATE INDEX idx_moderation_appeals_author ON moderation_appeals (author_id, created_at DESC);
CREATE INDEX idx_moderation_appeals_decided_by ON moderation_appeals (decided_by) WHERE decided_by IS NOT NULL;

---- create above / drop below ----

DROP TABLE moderation_appeals;
ALTER TABLE users DROP COLUMN disabled_reason;
ALTER TABLE moderation_log DROP COLUMN ground;
