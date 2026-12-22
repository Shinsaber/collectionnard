-- Migration 042 : traces des changements d'identifiants d'un compte (audit C-026 du 2026-12-21 ; décret
-- n° 2021-1362, art. 7 ; décision du mainteneur du 2026-12-22).
--
-- Un changement d'adresse électronique, de mot de passe ou un mot de passe posé par un lien de réinitialisation laisse
-- sa trace (opérations « email », « password », « password_reset ») ; celle d'un changement d'adresse garde l'adresse
-- remplacée, que la ligne du compte ne connaît plus. Purgée avec la trace, un an après (RunRetention).
ALTER TABLE content_traces ADD COLUMN previous_email VARCHAR(255);

---- create above / drop below ----

ALTER TABLE content_traces DROP COLUMN previous_email;
