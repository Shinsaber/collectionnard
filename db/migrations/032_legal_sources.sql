-- Migration 032 : texte « Sources et licences » (Phase 8, lot 1b — docs/phases/ouverture-publique.md).
--
-- Quatrième sorte de texte légal, écrite par un admin comme les trois autres : licence des contributions au
-- catalogue, sources de données ouvertes et leurs licences, lien éventuel vers le code. Décision du mainteneur du
-- 2026-11-20 : un texte de l'instance plutôt que des réglages lus par une route publique.
ALTER TABLE legal_documents DROP CONSTRAINT legal_documents_kind_check;
ALTER TABLE legal_documents ADD CONSTRAINT legal_documents_kind_check
    CHECK (kind IN ('legal_notice', 'terms', 'privacy', 'sources'));

---- create above / drop below ----

DELETE FROM legal_documents WHERE kind = 'sources';
ALTER TABLE legal_documents DROP CONSTRAINT legal_documents_kind_check;
ALTER TABLE legal_documents ADD CONSTRAINT legal_documents_kind_check
    CHECK (kind IN ('legal_notice', 'terms', 'privacy'));
