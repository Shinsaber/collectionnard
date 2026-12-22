-- Migration 043 : sessions coupées par un nouveau mot de passe (audit S-022 du 2026-12-21 ; décision du mainteneur du
-- 2026-12-22).
--
-- Le serveur relit le compte à chaque requête connectée (rôle, désactivation, conditions à accepter) ; un jeton
-- d'accès émis avant `sessions_valid_after` est refusé. La date est posée quand le membre change son mot de passe ou
-- en pose un par un lien de réinitialisation : l'appareil qui détenait l'ancien perd aussitôt sa session, au lieu de
-- la garder jusqu'à l'échéance de son jeton (ACCESS_TOKEN_TTL). Supprimée avec le compte.
ALTER TABLE users ADD COLUMN sessions_valid_after TIMESTAMPTZ;

---- create above / drop below ----

ALTER TABLE users DROP COLUMN sessions_valid_after;
