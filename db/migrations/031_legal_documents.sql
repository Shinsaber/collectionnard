-- Migration 031 : textes légaux de l'instance (Phase 8, lot 1 — docs/phases/ouverture-publique.md).
--
-- Mentions légales, conditions d'utilisation et politique de confidentialité, écrites par un admin et publiées sans
-- brouillon : une ligne par version, numérotée à partir de 1 pour chaque sorte, le corps en Markdown par langue
-- (`{"fr": "…", "en": "…"}`). Une version des conditions qui `requires_acceptance` demande à chaque membre de les
-- accepter à nouveau ; `users.terms_version` garde la dernière version acceptée, avec sa date (preuve de
-- l'acceptation). L'auteur d'une publication reste sans nom si son compte disparaît.
CREATE TABLE legal_documents (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind                VARCHAR(20) NOT NULL CHECK (kind IN ('legal_notice', 'terms', 'privacy')),
    version             INTEGER     NOT NULL CHECK (version > 0),
    body                JSONB       NOT NULL CHECK (jsonb_typeof(body) = 'object'),
    requires_acceptance BOOLEAN     NOT NULL DEFAULT false,
    published_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_by        UUID        REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE (kind, version)
);
CREATE INDEX idx_legal_documents_published_by ON legal_documents (published_by);

ALTER TABLE users
    ADD COLUMN terms_version     INTEGER CHECK (terms_version > 0),
    ADD COLUMN terms_accepted_at TIMESTAMPTZ;

---- create above / drop below ----

ALTER TABLE users
    DROP COLUMN terms_accepted_at,
    DROP COLUMN terms_version;
DROP TABLE legal_documents;
