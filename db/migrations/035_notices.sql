-- Migration 035 : signalement d'un contenu illicite par toute personne (Phase 8, lot 4 — décision 9 ; règlement (UE)
-- 2022/2065, art. 16).
--
-- 1. Un membre peut signaler un contenu comme illicite (`illegal`) : ces signalements passent en tête de la file.
-- 2. `notices` : signalements venus du formulaire public, connecté ou non. L'adresse de la page, la catégorie, les
--    explications, les nom et e-mail du notifiant (facultatifs pour un contenu pédopornographique, art. 16.2.c) et sa
--    déclaration de bonne foi ; la décision de la modération, que le notifiant lit par son lien de suivi (seule
--    l'empreinte du jeton est gardée, comme pour les invitations). Pas d'adresse IP : la limite de débit vit en mémoire.
--    Purgé un an après la décision (RunRetention).
ALTER TABLE reports DROP CONSTRAINT reports_reason_check;
ALTER TABLE reports ADD CONSTRAINT reports_reason_check
    CHECK (reason IN ('abusive', 'harassment', 'spoiler', 'spam', 'off_topic', 'illegal', 'other'));

CREATE TABLE notices (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash     CHAR(64)     NOT NULL UNIQUE,
    url            TEXT         NOT NULL,
    category       VARCHAR(30)  NOT NULL CHECK (category IN ('hate', 'harassment', 'defamation', 'child_abuse',
                                    'terrorism', 'intellectual_property', 'privacy', 'other')),
    explanation    TEXT         NOT NULL,
    notifier_name  VARCHAR(200),
    notifier_email VARCHAR(255),
    status         VARCHAR(20)  NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
    decision       TEXT,
    decided_by     UUID         REFERENCES users(id) ON DELETE SET NULL,
    decided_at     TIMESTAMPTZ,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_notices_open ON notices (created_at) WHERE status = 'open';
CREATE INDEX idx_notices_decided_by ON notices (decided_by) WHERE decided_by IS NOT NULL;

---- create above / drop below ----

DROP TABLE notices;
UPDATE reports SET reason = 'other' WHERE reason = 'illegal';
ALTER TABLE reports DROP CONSTRAINT reports_reason_check;
ALTER TABLE reports ADD CONSTRAINT reports_reason_check
    CHECK (reason IN ('abusive', 'harassment', 'spoiler', 'spam', 'off_topic', 'other'));
