-- Migration 034 : traces d'identification des auteurs de contenus (Phase 8, lot 3 — décision 6 ; LCEN, art. 6 ;
-- décrets n° 2021-1362 et 2021-1363 du 20 octobre 2021).
--
-- Pour chaque contenu publié ou modifié (avis, commentaire, article, proposition, image, profil) et chaque compte
-- créé : le compte, son nom à ce moment, la nature de l'opération, le contenu visé, l'adresse IP et la date. Sans clé
-- étrangère : la trace survit au compte, un an, comme closed_accounts ; RunRetention la purge. Lue par l'exploitant en
-- base, sur réquisition de l'autorité judiciaire : aucune route ne l'expose.
CREATE TABLE content_traces (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     UUID         NOT NULL,
    username    VARCHAR(100) NOT NULL,
    operation   VARCHAR(20)  NOT NULL,
    content_ref TEXT         NOT NULL,
    ip          INET,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_content_traces_created ON content_traces (created_at);
CREATE INDEX idx_content_traces_user ON content_traces (user_id);

---- create above / drop below ----

DROP TABLE content_traces;
