-- Migration 040 : noms d'utilisateur réservés (audit S-023 du 2026-12-21, décision du mainteneur du 2026-12-22).
--
-- Le nom d'un compte supprimé reste réservé un an : personne ne s'inscrit sous ce nom, pas même son ancien titulaire,
-- que rien ne permet de reconnaître (aucune adresse n'est vérifiée), sauf si un admin le libère
-- (DELETE /reserved-usernames/{username}). Table à part de closed_accounts, dont la finalité est l'obligation de
-- l'hébergeur (LCEN, lue sur réquisition seulement) : rien qu'un nom, en minuscules comme l'unicité des comptes
-- (migration 004), et sa date, sans lien vers le compte. Écrite par DeleteAccount, lue par l'inscription et par
-- `create-user`, purgée par RunRetention. Les comptes supprimés avant cette migration ne sont pas repris de
-- closed_accounts, pour la même raison.
CREATE TABLE reserved_usernames (
    username    VARCHAR(100) PRIMARY KEY CHECK (username = lower(username)),
    reserved_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_reserved_usernames_reserved_at ON reserved_usernames (reserved_at);

---- create above / drop below ----

DROP TABLE reserved_usernames;
