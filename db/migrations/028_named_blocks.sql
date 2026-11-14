-- Audit S-008 (décision du mainteneur, 2026-11-11) : on ne bloque plus depuis un contenu qui ne nomme pas son
-- auteur ; un tel contenu se signale. Un blocage « anonyme » s'appliquait au contenu signé du membre bloqué :
-- le bloqueur n'avait qu'à comparer avant et après pour retrouver l'auteur d'un avis anonyme.
--
-- Rupture : les blocages posés depuis un contenu anonyme sont supprimés (les convertir en blocages par nom
-- nommerait l'auteur). L'amitié et les recommandations qu'ils avaient écartées ne reviennent pas.

DELETE FROM user_blocks WHERE anonymous;
ALTER TABLE user_blocks DROP COLUMN anonymous;

---- create above / drop below ----

ALTER TABLE user_blocks ADD COLUMN anonymous BOOLEAN NOT NULL DEFAULT false;
