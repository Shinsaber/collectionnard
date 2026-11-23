-- Migration 039 : données d'identification selon le décret n° 2021-1362 du 20 octobre 2021 (Phase 8, lot 7 ;
-- décisions du mainteneur du 2026-11-23, docs/phases/ouverture-publique.md § 3).
--
-- Un compte fermé garde son nom d'utilisateur et son adresse e-mail cinq ans (identité civile, art. 2, 3°) et
-- l'empreinte de son dernier mot de passe un an (art. 3, 3°), effacée avant le reste de la ligne par RunRetention.
-- Chaque trace dit la nature de l'opération (art. 6 et 7 : création, modification ou suppression d'un contenu) ;
-- une trace écrite avant cette migration n'en a pas (création ou modification).
ALTER TABLE closed_accounts ADD COLUMN password_hash VARCHAR(255);
ALTER TABLE content_traces ADD COLUMN action VARCHAR(10) CHECK (action IN ('create', 'update', 'delete'));

---- create above / drop below ----

ALTER TABLE content_traces DROP COLUMN action;
ALTER TABLE closed_accounts DROP COLUMN password_hash;
