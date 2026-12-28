-- =============================================================================
-- Collectionnard — Migration 001 : schéma de la version 1.0
-- =============================================================================
-- Appliquée par `colec-server migrate` (tern, table schema_migrations). Elle réunit les 45 migrations d'avant la 1.0
-- (gardées par l'historique git) : une base d'avant la 1.0 est refusée, la 1.0 part d'une base vide.
--
-- NE PAS MODIFIER ce fichier une fois la 1.0 publiée : toute évolution du schéma va dans un nouveau fichier
-- db/migrations/NNN_description.sql. Une table nouvelle suit les règles de server/CLAUDE.md : un index par clé étrangère,
-- une ligne dans la carte des données personnelles si elle nomme un membre.
--
-- Irréversible : pas de bloc « down ». Revenir en arrière, c'est repartir d'une base vide ou restaurer une sauvegarde.
--
-- Modèle : docs/conception.md. Les attributs dynamiques sont en JSONB, validés par le serveur contre le JSON Schema du
-- méta-type. Aucun type n'est créé ici : ils viennent des paquets de domaine (server/internal/domains/packages).
--
--   1. Extensions et fonctions          7. Amis, blocages et recommandations
--   2. Comptes                          8. Prêts et cadeaux
--   3. Méta-types                       9. Avis, commentaires et articles
--   4. Catalogue                       10. Modération
--   5. Propositions                    11. Notifications, images, textes légaux et traces
--   6. Collections                     12. Rôle du serveur
-- =============================================================================


-- =============================================================================
-- 1. EXTENSIONS ET FONCTIONS
-- =============================================================================
-- CREATE EXTENSION exige un rôle propriétaire de la base.
CREATE EXTENSION IF NOT EXISTS "pgcrypto";   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS unaccent;     -- « serie » trouve « Série »

-- `unaccent()` n'est que STABLE (il dépend du dictionnaire) : une colonne générée exige une expression IMMUTABLE, d'où
-- cette enveloppe qui fige le dictionnaire.
CREATE FUNCTION f_unaccent(text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
    AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

CREATE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;


-- =============================================================================
-- 2. COMPTES
-- =============================================================================

-- Le nom est gardé tel que saisi ; l'unicité et la connexion portent sur lower(username).
CREATE TABLE users (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username                 VARCHAR(100) NOT NULL,
    email                    VARCHAR(255) NOT NULL UNIQUE,
    password                 VARCHAR(255) NOT NULL,           -- empreinte bcrypt
    -- contributor : écrit dans le catalogue (sans supprimer) et relit les propositions ; moderator : traite les
    -- signalements, sans écrire dans le catalogue.
    role                     VARCHAR(20)  NOT NULL DEFAULT 'user'
                             CHECK (role IN ('admin', 'contributor', 'moderator', 'user')),
    display_name             VARCHAR(100),
    bio                      TEXT,
    avatar                   VARCHAR(255),                    -- nom d'un envoi de /uploads
    profile_visibility       VARCHAR(10)  NOT NULL DEFAULT 'private'
                             CHECK (profile_visibility IN ('private', 'friends', 'members', 'public')),
    accepts_recommendations  BOOLEAN      NOT NULL DEFAULT true,
    -- Copie hors ligne de ses collections sur les appareils où il se connecte : demandée par le membre, à l'inscription
    -- ou dans son compte (audit C-029).
    offline_copy             BOOLEAN      NOT NULL DEFAULT false,
    -- Compte désactivé, et le motif montré à son titulaire à la connexion, une fois son mot de passe vérifié.
    disabled_at              TIMESTAMPTZ,
    disabled_reason          TEXT,
    -- Un jeton d'accès émis avant cette date est refusé : posée par tout nouveau mot de passe (audit S-022).
    sessions_valid_after     TIMESTAMPTZ,
    -- Dernière version des conditions acceptée, et quand (preuve de l'acceptation).
    terms_version            INTEGER CHECK (terms_version > 0),
    terms_accepted_at        TIMESTAMPTZ,
    -- Compte « membre supprimé », un seul : il reçoit les contributions qu'un membre choisit d'anonymiser en partant.
    -- Partagé par tous les membres supprimés : rien ne relie entre elles les contributions d'une même personne. Sans
    -- e-mail réel ni mot de passe utilisable, profil privé ; créé par le serveur à la première suppression.
    ghost                    BOOLEAN      NOT NULL DEFAULT false,
    created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at               TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_lower_key ON users (lower(username));
CREATE UNIQUE INDEX users_one_ghost ON users (ghost) WHERE ghost;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Jetons : seule leur empreinte SHA-256 est gardée, ici comme dans toutes les tables à `token_hash`.
-- Refresh tokens : rotation, un jeton est supprimé dès qu'il est consommé.
CREATE TABLE refresh_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  CHAR(64) NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_tokens_user    ON refresh_tokens (user_id);
CREATE INDEX idx_refresh_tokens_expires ON refresh_tokens (expires_at);

-- Invitations et liens de réinitialisation : le lien est montré une fois, à sa création, et sert une seule fois.
CREATE TABLE invitations (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash  VARCHAR(64)  NOT NULL UNIQUE,
    created_by  UUID         REFERENCES users(id) ON DELETE SET NULL,
    role        VARCHAR(20)  NOT NULL DEFAULT 'user'
                CHECK (role IN ('admin', 'contributor', 'moderator', 'user')),
    note        VARCHAR(255),
    expires_at  TIMESTAMPTZ  NOT NULL,
    used_at     TIMESTAMPTZ,
    used_by     UUID         REFERENCES users(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_invitations_created_by ON invitations (created_by);
CREATE INDEX idx_invitations_used_by ON invitations (used_by) WHERE used_by IS NOT NULL;

CREATE TABLE password_resets (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  VARCHAR(64)  NOT NULL UNIQUE,
    created_by  UUID         REFERENCES users(id) ON DELETE SET NULL,
    expires_at  TIMESTAMPTZ  NOT NULL,
    used_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_password_resets_user ON password_resets (user_id);
CREATE INDEX idx_password_resets_created_by ON password_resets (created_by) WHERE created_by IS NOT NULL;

-- Profil masqué par la modération : nom affiché, présentation et avatar sont déplacés ici (vidés dans `users`, ils ne se
-- lisent plus nulle part pour les autres). Son titulaire les voit et les modifie toujours ; rétablir le profil les remet
-- en place. Le nom d'utilisateur ne se masque pas : un nom inacceptable mène à la désactivation du compte.
CREATE TABLE hidden_profiles (
    user_id       UUID         PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    display_name  VARCHAR(100),
    bio           TEXT,
    avatar        VARCHAR(255),
    hidden_by     UUID         REFERENCES users(id) ON DELETE SET NULL,
    hidden_reason TEXT         NOT NULL,
    hidden_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_hidden_profiles_hidden_by ON hidden_profiles (hidden_by) WHERE hidden_by IS NOT NULL;

-- Identification d'un compte fermé, obligation de l'hébergeur (LCEN ; décret n° 2021-1362), lue sur réquisition
-- seulement : e-mail cinq ans avec la ligne, nom d'utilisateur un an (NULL ensuite) ; jamais le mot de passe, que la loi
-- ne vise pas. Sans clé étrangère : le compte n'existe plus. Purgée par RunRetention.
CREATE TABLE closed_accounts (
    user_id           UUID PRIMARY KEY,
    username          VARCHAR(100),
    email             VARCHAR(255) NOT NULL,
    created_at        TIMESTAMPTZ  NOT NULL,
    terms_version     INTEGER,
    terms_accepted_at TIMESTAMPTZ,
    closed_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
    closed_by_admin   BOOLEAN      NOT NULL DEFAULT false
);
CREATE INDEX idx_closed_accounts_closed_at ON closed_accounts (closed_at);

-- Nom d'un compte supprimé, réservé un an pour tous, ancien titulaire compris (rien ne permet de le reconnaître), sauf
-- si un admin le libère (audit S-023). À part de closed_accounts, dont la finalité est autre : un nom et une date, sans
-- lien vers le compte.
CREATE TABLE reserved_usernames (
    username    VARCHAR(100) PRIMARY KEY CHECK (username = lower(username)),
    reserved_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_reserved_usernames_reserved_at ON reserved_usernames (reserved_at);


-- =============================================================================
-- 3. MÉTA-TYPES
-- =============================================================================
-- `attributes_schema` est le JSON Schema des attributs des instances, avec les extensions `x-*` (docs/conception.md § 3) :
--   {"type": "object", "required": ["title"], "x-label": "{title}",
--    "properties": {"title": {"type": "string"}, "start_year": {"type": "integer", "minimum": 1900}}}

-- Types d'avis : le schéma liste les critères, notés de 0 à 10. `context_label` : libellé du choix de l'édition
-- utilisée (« Joué sur »), prise parmi les cibles des relations de `review_type_context_relations`.
CREATE TABLE review_types (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name               VARCHAR(100) NOT NULL UNIQUE,
    description        TEXT,
    attributes_schema  JSONB NOT NULL DEFAULT '{}',
    context_label      JSONB,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_review_types_updated_at
    BEFORE UPDATE ON review_types FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TABLE item_types (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(100) NOT NULL UNIQUE,
    description         TEXT,
    attributes_schema   JSONB NOT NULL DEFAULT '{}',
    -- Ordre d'affichage dans les listes et les sélecteurs (petit = en premier, puis par nom).
    display_order       INTEGER NOT NULL DEFAULT 100,
    -- NULL : ce type n'ouvre pas les avis (une personne, par exemple).
    review_type_id      UUID REFERENCES review_types(id) ON DELETE RESTRICT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_item_types_review_type ON item_types (review_type_id);
CREATE TRIGGER trg_item_types_updated_at
    BEFORE UPDATE ON item_types FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TABLE relation_types (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(100) NOT NULL UNIQUE,
    description         TEXT,
    attributes_schema   JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_relation_types_updated_at
    BEFORE UPDATE ON relation_types FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Types d'item possibles à la source et à la cible d'une relation.
CREATE TABLE relation_type_sources (
    relation_type_id UUID NOT NULL REFERENCES relation_types(id) ON DELETE CASCADE,
    item_type_id     UUID NOT NULL REFERENCES item_types(id),
    PRIMARY KEY (relation_type_id, item_type_id)
);
CREATE TABLE relation_type_targets (
    relation_type_id UUID NOT NULL REFERENCES relation_types(id) ON DELETE CASCADE,
    item_type_id     UUID NOT NULL REFERENCES item_types(id),
    PRIMARY KEY (relation_type_id, item_type_id)
);

CREATE TABLE review_type_context_relations (
    review_type_id    UUID NOT NULL REFERENCES review_types(id) ON DELETE CASCADE,
    relation_type_id  UUID NOT NULL REFERENCES relation_types(id) ON DELETE CASCADE,
    PRIMARY KEY (review_type_id, relation_type_id)
);

CREATE TABLE collection_types (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(100) NOT NULL UNIQUE,
    description         TEXT,
    attributes_schema   JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_collection_types_updated_at
    BEFORE UPDATE ON collection_types FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Types d'item permis dans les collections d'un type ; aucune ligne = tous. Seuls les ajouts sont contrôlés : un item
-- déjà présent et devenu non permis est conservé. Pas de cascade depuis item_types : une liste vidée par la suppression
-- d'un type permettrait silencieusement tous les autres.
CREATE TABLE collection_type_item_types (
    collection_type_id  UUID NOT NULL REFERENCES collection_types(id) ON DELETE CASCADE,
    item_type_id        UUID NOT NULL REFERENCES item_types(id),
    PRIMARY KEY (collection_type_id, item_type_id)
);
CREATE INDEX idx_collection_type_item_types_item_type ON collection_type_item_types (item_type_id);

-- Origine d'un méta-type installé par un paquet de domaine : domaine, version et copie de référence (`base`, le type tel
-- que le paquet l'a appliqué). Une mise à jour compare référence, type local et nouveau paquet : elle garde les
-- modifications de l'instance. Pas de clé étrangère : une origine sans type signale un type supprimé localement, que la
-- mise à jour ne recrée pas.
CREATE TABLE meta_type_origins (
    kind             VARCHAR(20) NOT NULL
                     CHECK (kind IN ('item_types', 'relation_types', 'collection_types', 'review_types')),
    meta_type_id     UUID        NOT NULL,
    domain           VARCHAR(50) NOT NULL,
    package_version  INTEGER     NOT NULL,
    base             JSONB       NOT NULL,
    installed_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (kind, meta_type_id)
);
CREATE INDEX idx_meta_type_origins_domain ON meta_type_origins (domain);


-- =============================================================================
-- 4. CATALOGUE
-- =============================================================================

-- `search_tsv` indexe toutes les chaînes et tous les nombres des attributs, à toute profondeur (textes par langue
-- compris), hors URL et chemins (galeries d'images). Dictionnaire `simple`, sans racinisation : neutre vis-à-vis de la
-- langue. Le serveur cherche par préfixe (`break:* & bad:*`).
CREATE TABLE items (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_type_id    UUID NOT NULL REFERENCES item_types(id),
    attributes      JSONB NOT NULL DEFAULT '{}',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    search_tsv      tsvector GENERATED ALWAYS AS (
        to_tsvector('simple', f_unaccent(jsonb_path_query_array(
            attributes,
            'strict $.** ? ((@.type() == "string" && !(@ like_regex "^(/|https?://)")) || @.type() == "number")'
        )::text))
    ) STORED
);
CREATE INDEX idx_items_type       ON items (item_type_id);
CREATE INDEX idx_items_attributes ON items USING GIN (attributes);
CREATE INDEX idx_items_search     ON items USING GIN (search_tsv);
CREATE TRIGGER trg_items_updated_at
    BEFORE UPDATE ON items FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Relations : un graphe orienté libre, où un item s'atteint par plusieurs chemins.
CREATE TABLE item_relations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    relation_type_id    UUID NOT NULL REFERENCES relation_types(id),
    source_item_id      UUID NOT NULL REFERENCES items(id),
    target_item_id      UUID NOT NULL REFERENCES items(id),
    attributes          JSONB NOT NULL DEFAULT '{}',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (relation_type_id, source_item_id, target_item_id),
    CHECK (source_item_id != target_item_id)
);
CREATE INDEX idx_relations_source ON item_relations (source_item_id);
CREATE INDEX idx_relations_target ON item_relations (target_item_id);
CREATE TRIGGER trg_item_relations_updated_at
    BEFORE UPDATE ON item_relations FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TABLE tags (
    id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name    VARCHAR(100) NOT NULL UNIQUE
);
CREATE TABLE item_tags (
    item_id UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    tag_id  UUID NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, tag_id)
);
CREATE INDEX idx_item_tags_tag ON item_tags (tag_id);

-- Ancienne adresse d'un item fusionné dans un autre : sa fiche mène à celle qui l'a remplacé, et un fichier ou une
-- proposition d'avant la fusion ne le fait pas renaître. Qui a fusionné se lit dans `item_history` (origine `merge`).
-- `retired_id` n'a pas de clé étrangère : l'item n'existe plus.
CREATE TABLE item_merges (
    retired_id  UUID PRIMARY KEY,
    kept_id     UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (retired_id <> kept_id)
);
CREATE INDEX idx_item_merges_kept ON item_merges (kept_id);

-- Historique : une ligne par écriture d'un item ou d'une relation, écrite par un déclencheur (aucune écriture ne peut
-- l'oublier). Attributs complets avant et après (NULL : création, suppression). Pas de clé étrangère vers l'entité :
-- l'historique d'une entité supprimée est gardé. L'auteur et l'origine viennent des réglages de transaction
-- `colec.user_id`, `colec.origin` et `colec.origin_ref` (store.begin) ; sans eux : `system` (seeds, SQL à la main).
CREATE TABLE item_history (
    id            BIGSERIAL PRIMARY KEY,
    item_id       UUID NOT NULL,
    version       INTEGER NOT NULL,
    item_type_id  UUID NOT NULL,
    user_id       UUID REFERENCES users(id) ON DELETE SET NULL,
    origin        VARCHAR(20) NOT NULL,
    origin_ref    TEXT,
    before        JSONB,
    after         JSONB,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (item_id, version)
);
CREATE INDEX item_history_user_idx ON item_history (user_id, created_at);

CREATE TABLE relation_history (
    id                BIGSERIAL PRIMARY KEY,
    relation_id       UUID NOT NULL,
    version           INTEGER NOT NULL,
    relation_type_id  UUID NOT NULL,
    source_item_id    UUID NOT NULL,
    target_item_id    UUID NOT NULL,
    user_id           UUID REFERENCES users(id) ON DELETE SET NULL,
    origin            VARCHAR(20) NOT NULL,
    origin_ref        TEXT,
    before            JSONB,
    after             JSONB,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (relation_id, version)
);
CREATE INDEX relation_history_source_idx ON relation_history (source_item_id, created_at);
CREATE INDEX relation_history_target_idx ON relation_history (target_item_id, created_at);
CREATE INDEX idx_relation_history_user ON relation_history (user_id) WHERE user_id IS NOT NULL;

CREATE FUNCTION colec_actor_user() RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('colec.user_id', true), '')::uuid
$$;
CREATE FUNCTION colec_actor_origin() RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT COALESCE(NULLIF(current_setting('colec.origin', true), ''), 'system')
$$;
CREATE FUNCTION colec_actor_ref() RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('colec.origin_ref', true), '')
$$;

CREATE FUNCTION colec_item_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    rec items%ROWTYPE;
BEGIN
    IF TG_OP = 'DELETE' THEN rec := OLD; ELSE rec := NEW; END IF;
    IF TG_OP = 'UPDATE' AND OLD.attributes IS NOT DISTINCT FROM NEW.attributes
       AND OLD.item_type_id = NEW.item_type_id THEN
        RETURN NULL;
    END IF;
    INSERT INTO item_history (item_id, version, item_type_id, user_id, origin, origin_ref, before, after)
    VALUES (
        rec.id,
        COALESCE((SELECT max(version) FROM item_history WHERE item_id = rec.id), 0) + 1,
        rec.item_type_id, colec_actor_user(), colec_actor_origin(), colec_actor_ref(),
        CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.attributes END,
        CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.attributes END
    );
    RETURN NULL;
END
$$;
CREATE TRIGGER items_history AFTER INSERT OR UPDATE OR DELETE ON items
    FOR EACH ROW EXECUTE FUNCTION colec_item_history();

CREATE FUNCTION colec_relation_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    rec item_relations%ROWTYPE;
BEGIN
    IF TG_OP = 'DELETE' THEN rec := OLD; ELSE rec := NEW; END IF;
    IF TG_OP = 'UPDATE' AND OLD.attributes IS NOT DISTINCT FROM NEW.attributes
       AND OLD.relation_type_id = NEW.relation_type_id AND OLD.source_item_id = NEW.source_item_id AND OLD.target_item_id = NEW.target_item_id THEN
        RETURN NULL;
    END IF;
    INSERT INTO relation_history (relation_id, version, relation_type_id, source_item_id, target_item_id,
                                  user_id, origin, origin_ref, before, after)
    VALUES (
        rec.id,
        COALESCE((SELECT max(version) FROM relation_history WHERE relation_id = rec.id), 0) + 1,
        rec.relation_type_id, rec.source_item_id, rec.target_item_id,
        colec_actor_user(), colec_actor_origin(), colec_actor_ref(),
        CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.attributes END,
        CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.attributes END
    );
    RETURN NULL;
END
$$;
CREATE TRIGGER item_relations_history AFTER INSERT OR UPDATE OR DELETE ON item_relations
    FOR EACH ROW EXECUTE FUNCTION colec_relation_history();


-- =============================================================================
-- 5. PROPOSITIONS
-- =============================================================================

-- `catalog` : items et relations au format de l'import (`payload`), avec l'état des entités modifiées à la soumission
-- (`base`, `{"items": {id: attributs}, "relations": {id: attributs}, "tags": {id: [étiquettes]}}`) : une entité changée
-- depuis est un conflit.
-- `schema_suggestion` et `report` ne portent qu'un texte, un signalement de fiche visant un item (`item_id`).
CREATE TABLE proposals (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind            VARCHAR(20) NOT NULL CHECK (kind IN ('catalog', 'schema_suggestion', 'report')),
    status          VARCHAR(20) NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'pending', 'changes_requested', 'accepted', 'rejected', 'withdrawn')),
    title           VARCHAR(200) NOT NULL,
    description     TEXT,
    payload         JSONB,
    base            JSONB,
    item_id         UUID REFERENCES items(id) ON DELETE SET NULL,
    reviewer_id     UUID REFERENCES users(id) ON DELETE SET NULL,
    review_comment  TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    submitted_at    TIMESTAMPTZ,
    decided_at      TIMESTAMPTZ
);
CREATE INDEX proposals_author_idx ON proposals (author_id, created_at DESC);
CREATE INDEX proposals_status_idx ON proposals (status, submitted_at);
CREATE INDEX idx_proposals_reviewer ON proposals (reviewer_id) WHERE reviewer_id IS NOT NULL;

-- Discussion entre l'auteur et ceux qui relisent.
CREATE TABLE proposal_comments (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    proposal_id  UUID NOT NULL REFERENCES proposals(id) ON DELETE CASCADE,
    author_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body         TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX proposal_comments_proposal_idx ON proposal_comments (proposal_id, created_at);
CREATE INDEX idx_proposal_comments_author ON proposal_comments (author_id);


-- =============================================================================
-- 6. COLLECTIONS
-- =============================================================================

CREATE TABLE collections (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    collection_type_id  UUID NOT NULL REFERENCES collection_types(id),
    name                VARCHAR(255) NOT NULL,
    description         TEXT,
    -- Privée par défaut : rien ne s'ouvre sans un choix du propriétaire.
    visibility          VARCHAR(10) NOT NULL DEFAULT 'private'
                        CHECK (visibility IN ('private', 'friends', 'members', 'public')),
    -- Champs cachés à tout autre lecteur que le propriétaire. NULL : les propriétés `x-private` du type ; sinon, la
    -- liste complète, qui remplace ce défaut.
    hidden_fields       TEXT[],
    -- Ordre des lots à l'ouverture (vide = ajout le plus récent) : valeurs du paramètre `sort` de la liste.
    default_sort        TEXT NOT NULL DEFAULT '',
    -- Type des parents par lesquels la collection se regroupe à l'ouverture (éditions, saisons, univers…), au travers
    -- des relations de composition. NULL = liste simple.
    group_by            UUID REFERENCES item_types(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, name)
);
CREATE INDEX idx_collections_type ON collections (collection_type_id);
CREATE INDEX collections_visibility_idx ON collections (user_id, visibility);
CREATE INDEX idx_collections_group_by ON collections (group_by);
CREATE TRIGGER trg_collections_updated_at
    BEFORE UPDATE ON collections FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Types d'item acceptés, resserrés par le propriétaire dans la limite de son type de collection ; aucune ligne = tout ce
-- que permet le type.
CREATE TABLE collection_item_types (
    collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    item_type_id  UUID NOT NULL REFERENCES item_types(id) ON DELETE CASCADE,
    PRIMARY KEY (collection_id, item_type_id)
);

-- Une ligne est un **lot** : un ou plusieurs exemplaires identiques d'un item. Un même item peut former plusieurs lots
-- d'une collection (un état ou une finition différents).
CREATE TABLE collection_items (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    collection_id   UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    item_id         UUID NOT NULL REFERENCES items(id),
    quantity        INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 100000),
    attributes      JSONB NOT NULL DEFAULT '{}',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_collection_items_collection ON collection_items (collection_id, item_id);
CREATE INDEX idx_collection_items_item ON collection_items (item_id);
-- Changer d'item n'est pas modifier : ce qui suit une fusion de fiches garde sa date (de même pour les avis et articles).
CREATE TRIGGER trg_collection_items_updated_at
    BEFORE UPDATE ON collection_items FOR EACH ROW
    WHEN (OLD.item_id = NEW.item_id) EXECUTE FUNCTION update_updated_at();

-- Liens de partage secrets : lecture seule, valables quelle que soit la visibilité, jusqu'à leur révocation.
CREATE TABLE share_links (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
    token_hash    VARCHAR(64) NOT NULL UNIQUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at    TIMESTAMPTZ
);
CREATE INDEX share_links_collection_idx ON share_links (collection_id);


-- =============================================================================
-- 7. AMIS, BLOCAGES ET RECOMMANDATIONS
-- =============================================================================

-- Une amitié est réciproque : une seule ligne par paire, quel que soit le sens. Refuser, annuler ou rompre la supprime.
CREATE TABLE friendships (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requester_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    addressee_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status        VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    accepted_at   TIMESTAMPTZ,
    CHECK (requester_id <> addressee_id),
    CHECK ((status = 'accepted') = (accepted_at IS NOT NULL))
);
CREATE UNIQUE INDEX friendships_pair ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX friendships_requester ON friendships (requester_id);
CREATE INDEX friendships_addressee ON friendships (addressee_id);

-- Lien d'ami d'un profil privé, que son nom ne peut pas inviter (les noms se devineraient) : à usage unique, limité dans
-- le temps, supprimé une fois utilisé.
CREATE TABLE friend_links (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash  TEXT NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX friend_links_user ON friend_links (user_id);

-- On ne bloque qu'un membre que l'on sait nommer (audit S-008) : un blocage posé depuis un contenu anonyme, dont
-- l'effet se verrait sur les contenus signés, désignerait son auteur.
CREATE TABLE user_blocks (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    blocker_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)
);
CREATE INDEX user_blocks_blocked ON user_blocks (blocked_id);

-- Un item recommandé à un membre, une seule fois tant qu'il n'a pas écarté la recommandation.
CREATE TABLE recommendations (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id       UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    message       TEXT NOT NULL DEFAULT '',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    read_at       TIMESTAMPTZ,
    UNIQUE (sender_id, recipient_id, item_id),
    CHECK (sender_id <> recipient_id)
);
CREATE INDEX recommendations_recipient ON recommendations (recipient_id, created_at DESC);
CREATE INDEX recommendations_item ON recommendations (item_id);


-- =============================================================================
-- 8. PRÊTS ET CADEAUX
-- =============================================================================

-- Prêt d'une part d'un lot d'une collection `x-lendable`. L'emprunteur est un ami ou un simple nom ; `borrower_name`
-- garde le nom du moment, même si le compte disparaît. La somme des prêts en cours ne dépasse pas la quantité du lot
-- (contrôlée dans la transaction). Un prêt rendu reste comme historique. `reminded_at` : rappel de retard envoyé pour
-- l'échéance en cours.
CREATE TABLE loans (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lot_id        UUID NOT NULL REFERENCES collection_items(id) ON DELETE CASCADE,
    quantity      INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 100000),
    borrower_id   UUID REFERENCES users(id) ON DELETE SET NULL,
    borrower_name TEXT NOT NULL CHECK (length(borrower_name) BETWEEN 1 AND 100),
    lent_at       DATE NOT NULL DEFAULT current_date,
    due_at        DATE,
    returned_at   DATE,
    note          TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
    reminded_at   TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (due_at IS NULL OR due_at >= lent_at),
    CHECK (returned_at IS NULL OR returned_at >= lent_at)
);
CREATE INDEX loans_lot ON loans (lot_id);
CREATE INDEX loans_borrower ON loans (borrower_id) WHERE borrower_id IS NOT NULL;
CREATE INDEX loans_overdue ON loans (due_at) WHERE returned_at IS NULL AND due_at IS NOT NULL;

-- Part d'un lot d'une liste `x-reservable` qu'un ami réserve pour l'offrir.
--   reserved : SECRET, jamais renvoyé au propriétaire (ni listes, ni exports, ni statistiques, ni copie hors ligne) ;
--              vaut jusqu'à `expires_at` inclus, appliqué à chaque lecture.
--   given    : remis, la surprise est levée ; le propriétaire confirme, ou refuse (réservation supprimée).
--   received : les exemplaires ont quitté sa liste ; reste l'historique, `lot_id` NULL.
-- Un lot supprimé laisse la réservation (`lot_id` NULL) pour que l'offrant en soit prévenu (`notified_at`).
CREATE TABLE gift_reservations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lot_id              UUID REFERENCES collection_items(id) ON DELETE SET NULL,
    item_id             UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    owner_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    giver_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    quantity            INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 100000),
    status              VARCHAR(10) NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'given', 'received')),
    note                TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 500),
    expires_at          DATE NOT NULL DEFAULT (current_date + 60),
    expiry_reminded_at  TIMESTAMPTZ,
    notified_at         TIMESTAMPTZ,
    given_at            TIMESTAMPTZ,
    received_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (owner_id <> giver_id)
);
CREATE INDEX gift_reservations_lot ON gift_reservations (lot_id) WHERE lot_id IS NOT NULL;
CREATE INDEX gift_reservations_item ON gift_reservations (item_id);
CREATE INDEX gift_reservations_owner ON gift_reservations (owner_id, status);
CREATE INDEX gift_reservations_giver ON gift_reservations (giver_id);
CREATE INDEX gift_reservations_left ON gift_reservations (giver_id) WHERE lot_id IS NULL AND notified_at IS NULL;
CREATE INDEX gift_reservations_expiring ON gift_reservations (expires_at) WHERE status = 'reserved';

-- Un lot supprimé vaut réception de ses cadeaux remis : sans lot, le propriétaire n'aurait plus rien à confirmer.
CREATE FUNCTION gift_lot_deleted() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE gift_reservations SET status = 'received', received_at = now(), updated_at = now()
    WHERE lot_id = OLD.id AND status = 'given';
    RETURN OLD;
END $$;
CREATE TRIGGER gift_lot_deleted BEFORE DELETE ON collection_items
    FOR EACH ROW EXECUTE FUNCTION gift_lot_deleted();


-- =============================================================================
-- 9. AVIS, COMMENTAIRES ET ARTICLES
-- =============================================================================
-- `hidden_*` : contenu masqué par la modération ; il sort des listes et des moyennes, son auteur le voit avec le motif.

-- Un avis par membre et par item, sur l'œuvre et non sur un exemplaire.
CREATE TABLE reviews (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id             UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    -- Note globale (les deux NULL), ou note par critère : `rating` est alors la moyenne calculée par le serveur.
    review_type_id      UUID REFERENCES review_types(id) ON DELETE RESTRICT,
    criteria            JSONB,
    rating              NUMERIC(3,1) NOT NULL CHECK (rating >= 0 AND rating <= 10),
    body                TEXT NOT NULL DEFAULT '',
    spoiler             BOOLEAN NOT NULL DEFAULT false,
    lang                VARCHAR(10) NOT NULL,
    -- private : note seule pour tous ; friends, members : signé pour eux, note seule pour les autres ; anonymous : texte
    -- sans auteur ; public : signé pour tous. Toute note compte dans la moyenne.
    visibility          VARCHAR(10) NOT NULL
                        CHECK (visibility IN ('private', 'friends', 'members', 'anonymous', 'public')),
    -- Édition jouée, vue, lue ou écoutée. Jamais montrée sur un avis non signé : une édition rare désignerait son
    -- propriétaire.
    context_item_id     UUID REFERENCES items(id) ON DELETE SET NULL,
    comments_closed_at  TIMESTAMPTZ,
    -- Avis rattaché au compte « membre supprimé » : plusieurs membres supprimés ont pu noter le même item.
    anonymized          BOOLEAN NOT NULL DEFAULT false,
    hidden_at           TIMESTAMPTZ,
    hidden_by           UUID REFERENCES users(id) ON DELETE SET NULL,
    hidden_reason       TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((criteria IS NULL) = (review_type_id IS NULL))
);
CREATE UNIQUE INDEX reviews_user_item ON reviews (user_id, item_id) WHERE NOT anonymized;
-- Index entier : l'unicité partielle ne sert pas à la suppression d'un compte.
CREATE INDEX idx_reviews_user ON reviews (user_id);
CREATE INDEX idx_reviews_item ON reviews (item_id, created_at DESC);
CREATE INDEX idx_reviews_review_type ON reviews (review_type_id);
CREATE INDEX idx_reviews_context ON reviews (context_item_id) WHERE context_item_id IS NOT NULL;
CREATE INDEX idx_reviews_hidden_by ON reviews (hidden_by) WHERE hidden_by IS NOT NULL;
-- La date d'un avis est celle de son auteur : ni la modération, ni la fermeture du fil, ni une fusion ne la changent
-- (la fusion garde le dernier avis écrit).
CREATE TRIGGER trg_reviews_updated_at
    BEFORE UPDATE OF review_type_id, criteria, rating, body, spoiler, lang, visibility ON reviews
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Une réaction donne une intention ou une émotion ; elle n'envoie jamais un avis en modération.
CREATE TABLE review_reactions (
    review_id   UUID NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind        VARCHAR(20) NOT NULL CHECK (kind IN ('interesting', 'tempting', 'funny', 'disapprove')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (review_id, user_id, kind)
);
CREATE INDEX idx_review_reactions_user ON review_reactions (user_id);

-- Nouvelle d'une œuvre relayée par un membre : un titre, un lien, un mot. L'article d'un membre attend d'être validé ;
-- les admins et les modérateurs publient directement.
CREATE TABLE item_articles (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id             UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    author_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title               VARCHAR(200) NOT NULL,
    url                 VARCHAR(2000) NOT NULL CHECK (url ~* '^https?://'),
    message             TEXT NOT NULL DEFAULT '',
    lang                VARCHAR(10) NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'rejected')),
    reviewed_by         UUID REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at         TIMESTAMPTZ,
    reject_reason       TEXT,
    hidden_at           TIMESTAMPTZ,
    hidden_by           UUID REFERENCES users(id) ON DELETE SET NULL,
    hidden_reason       TEXT,
    comments_closed_at  TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX item_articles_item ON item_articles (item_id, created_at DESC);
CREATE INDEX item_articles_author ON item_articles (author_id);
CREATE INDEX item_articles_pending ON item_articles (created_at) WHERE status = 'pending';
CREATE INDEX idx_item_articles_hidden_by ON item_articles (hidden_by) WHERE hidden_by IS NOT NULL;
CREATE INDEX idx_item_articles_reviewed_by ON item_articles (reviewed_by) WHERE reviewed_by IS NOT NULL;
-- Comme pour un avis : valider, masquer ou fermer le fil n'est pas modifier.
CREATE TRIGGER trg_item_articles_updated_at
    BEFORE UPDATE OF title, url, message, lang ON item_articles
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Fil à plat d'un avis ou d'un article. Retirer un message sans trace changerait le sens des réponses : un commentaire
-- supprimé par son auteur garde sa place (`deleted_at`, texte effacé), sauf s'il était le dernier.
CREATE TABLE comments (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_kind    VARCHAR(20) NOT NULL CHECK (target_kind IN ('review', 'article')),
    target_id      UUID NOT NULL,
    author_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body           TEXT NOT NULL,
    edited_at      TIMESTAMPTZ,
    deleted_at     TIMESTAMPTZ,
    hidden_at      TIMESTAMPTZ,
    hidden_by      UUID REFERENCES users(id) ON DELETE SET NULL,
    hidden_reason  TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX comments_target ON comments (target_kind, target_id, created_at);
CREATE INDEX comments_author ON comments (author_id);
CREATE INDEX idx_comments_hidden_by ON comments (hidden_by) WHERE hidden_by IS NOT NULL;
CREATE TRIGGER trg_comments_updated_at
    BEFORE UPDATE ON comments FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Le fil part avec son avis ou son article (suppressions en cascade comprises).
CREATE FUNCTION delete_review_comments() RETURNS trigger AS $$
BEGIN
    DELETE FROM comments WHERE target_kind = 'review' AND target_id = OLD.id;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_reviews_delete_comments
    AFTER DELETE ON reviews FOR EACH ROW EXECUTE FUNCTION delete_review_comments();

CREATE FUNCTION delete_article_comments() RETURNS trigger AS $$
BEGIN
    DELETE FROM comments WHERE target_kind = 'article' AND target_id = OLD.id;
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_item_articles_delete_comments
    AFTER DELETE ON item_articles FOR EACH ROW EXECUTE FUNCTION delete_article_comments();


-- =============================================================================
-- 10. MODÉRATION
-- =============================================================================

-- Signalements des membres. `target_id` n'a pas de clé étrangère : quatre sortes de cibles.
CREATE TABLE reports (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_kind  VARCHAR(20) NOT NULL CHECK (target_kind IN ('review', 'comment', 'article', 'profile')),
    target_id    UUID NOT NULL,
    reporter_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason       VARCHAR(20) NOT NULL
                 CHECK (reason IN ('abusive', 'harassment', 'spoiler', 'spam', 'off_topic', 'illegal', 'other')),
    details      TEXT NOT NULL DEFAULT '',
    status       VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
    handled_by   UUID REFERENCES users(id) ON DELETE SET NULL,
    handled_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Un seul signalement ouvert par signaleur et par cible.
CREATE UNIQUE INDEX reports_open_once ON reports (reporter_id, target_kind, target_id) WHERE status = 'open';
CREATE INDEX reports_open ON reports (target_kind, target_id) WHERE status = 'open';
CREATE INDEX reports_reporter ON reports (reporter_id, status, handled_at);
CREATE INDEX idx_reports_handled_by ON reports (handled_by) WHERE handled_by IS NOT NULL;

-- Un signalement ne survit pas à sa cible (audit Q-013) : clos `dismissed` sans modérateur (`handled_by` vide), ce qui le
-- distingue d'un classement sans suite, seul compté chez le signaleur. AFTER DELETE couvre aussi les cascades.
CREATE FUNCTION close_target_reports() RETURNS trigger AS $$
BEGIN
    UPDATE reports SET status = 'dismissed', handled_at = now()
    WHERE target_kind = TG_ARGV[0] AND target_id = OLD.id AND status = 'open';
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_reviews_close_reports
    AFTER DELETE ON reviews FOR EACH ROW EXECUTE FUNCTION close_target_reports('review');
CREATE TRIGGER trg_item_articles_close_reports
    AFTER DELETE ON item_articles FOR EACH ROW EXECUTE FUNCTION close_target_reports('article');
CREATE TRIGGER trg_comments_close_reports
    AFTER DELETE ON comments FOR EACH ROW EXECUTE FUNCTION close_target_reports('comment');
CREATE TRIGGER trg_users_close_reports
    AFTER DELETE ON users FOR EACH ROW EXECUTE FUNCTION close_target_reports('profile');
-- Un commentaire réduit à sa trace n'a plus rien à modérer.
CREATE TRIGGER trg_comments_trace_close_reports
    AFTER UPDATE OF deleted_at ON comments FOR EACH ROW
    WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION close_target_reports('comment');

-- Journal de toute action, avec une copie du contenu : l'entrée reste lisible si l'auteur le supprime.
CREATE TABLE moderation_log (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    action            VARCHAR(20) NOT NULL CHECK (action IN ('hide', 'restore', 'dismiss')),
    target_kind       VARCHAR(20) NOT NULL,
    target_id         UUID NOT NULL,
    target_author_id  UUID REFERENCES users(id) ON DELETE SET NULL,
    moderator_id      UUID REFERENCES users(id) ON DELETE SET NULL,
    -- Fondement d'un masquage, donné à l'auteur avec le motif (règlement (UE) 2022/2065, art. 17) : une règle des
    -- conditions, ou un contenu illicite. NULL pour les autres actions.
    ground            VARCHAR(20) CHECK (ground IN ('terms', 'illegal')),
    reason            TEXT NOT NULL DEFAULT '',
    excerpt           TEXT NOT NULL DEFAULT '',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX moderation_log_author ON moderation_log (target_author_id, created_at DESC);
CREATE INDEX moderation_log_recent ON moderation_log (created_at DESC);
CREATE INDEX idx_moderation_log_moderator ON moderation_log (moderator_id) WHERE moderator_id IS NOT NULL;

-- Ajout seul, gardé par la base et non par le seul code. Deux exceptions : la clé étrangère qui met à NULL l'auteur ou
-- le modérateur d'un compte supprimé, et la purge à deux ans (`purge_moderation_log`, § 12), qui s'annonce par le réglage
-- de transaction `colec.retention`.
CREATE FUNCTION moderation_log_append_only() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'TRUNCATE' THEN
        RAISE EXCEPTION 'moderation_log is append-only';
    END IF;
    IF TG_OP = 'DELETE' THEN
        IF current_setting('colec.retention', true) = 'on' THEN
            RETURN OLD;
        END IF;
        RAISE EXCEPTION 'moderation_log is append-only';
    END IF;
    IF (NEW.target_author_id IS NULL OR NEW.target_author_id = OLD.target_author_id)
        AND (NEW.moderator_id IS NULL OR NEW.moderator_id = OLD.moderator_id)
        AND (NEW.id, NEW.action, NEW.target_kind, NEW.target_id, NEW.reason, NEW.excerpt, NEW.ground, NEW.created_at)
            IS NOT DISTINCT FROM
            (OLD.id, OLD.action, OLD.target_kind, OLD.target_id, OLD.reason, OLD.excerpt, OLD.ground, OLD.created_at)
    THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'moderation_log is append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_moderation_log_append_only
    BEFORE UPDATE OR DELETE ON moderation_log FOR EACH ROW EXECUTE FUNCTION moderation_log_append_only();
CREATE TRIGGER trg_moderation_log_no_truncate
    BEFORE TRUNCATE ON moderation_log FOR EACH STATEMENT EXECUTE FUNCTION moderation_log_append_only();

-- Contestation d'un masquage par l'auteur (art. 20) : une seule ouverte par contenu, décidée par un autre modérateur que
-- celui qui a masqué, ou par un admin. Rétablir le contenu la clôt. Purgée deux ans après sa décision.
CREATE TABLE moderation_appeals (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_kind  VARCHAR(20) NOT NULL CHECK (target_kind IN ('review', 'comment', 'article', 'profile')),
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

-- Signalement d'un contenu illicite par toute personne (art. 16), que le notifiant suit par un lien secret. Nom et
-- e-mail sont facultatifs pour un contenu pédopornographique (art. 16.2.c). Pas d'adresse IP : la limite de débit vit en
-- mémoire. Purgé un an après la décision.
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


-- =============================================================================
-- 11. NOTIFICATIONS, IMAGES, TEXTES LÉGAUX ET TRACES
-- =============================================================================

-- Une ligne par événement pour un compte ; `payload` porte les références (proposition, titre…).
CREATE TABLE notifications (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind        VARCHAR(40) NOT NULL,
    payload     JSONB NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    read_at     TIMESTAMPTZ
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;

-- Images envoyées par un compte, pour son plafond cumulé (UPLOAD_STORAGE_QUOTA). Les lignes partent avec le compte ; le
-- fichier reste tant qu'une fiche, un profil ou une proposition le nomme.
CREATE TABLE uploads (
    user_id    UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       VARCHAR(255) NOT NULL,
    size       BIGINT       NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, name)
);
CREATE INDEX idx_uploads_name ON uploads (name);

-- Textes légaux écrits par un admin, publiés sans brouillon : une ligne par version, le corps en Markdown par langue
-- (`{"fr": "…", "en": "…"}`). Une version des conditions qui `requires_acceptance` est à accepter par chaque membre.
CREATE TABLE legal_documents (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind                VARCHAR(20) NOT NULL CHECK (kind IN ('legal_notice', 'terms', 'privacy', 'sources')),
    version             INTEGER     NOT NULL CHECK (version > 0),
    body                JSONB       NOT NULL CHECK (jsonb_typeof(body) = 'object'),
    requires_acceptance BOOLEAN     NOT NULL DEFAULT false,
    published_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_by        UUID        REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE (kind, version)
);
CREATE INDEX idx_legal_documents_published_by ON legal_documents (published_by);

-- Traces d'identification des auteurs de contenus (LCEN, art. 6 ; décret n° 2021-1362) : le compte, son nom du moment,
-- la nature de l'opération, le contenu, l'adresse IP et la date. Un changement d'identifiant du compte en laisse une ;
-- celui de l'adresse électronique garde l'ancienne (audit C-026). Sans clé étrangère : la trace survit au compte, un an.
-- Lue en base, sur réquisition de l'autorité judiciaire : aucune route ne l'expose.
CREATE TABLE content_traces (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         UUID         NOT NULL,
    username        VARCHAR(100) NOT NULL,
    operation       VARCHAR(20)  NOT NULL,
    action          VARCHAR(10)  CHECK (action IN ('create', 'update', 'delete')),
    content_ref     TEXT         NOT NULL,
    previous_email  VARCHAR(255),
    ip              INET,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX idx_content_traces_created ON content_traces (created_at);
CREATE INDEX idx_content_traces_user ON content_traces (user_id);


-- =============================================================================
-- 12. RÔLE DU SERVEUR (audit S-021)
-- =============================================================================
-- Le serveur se connecte avec `colec_app` (dbmigrate.AppRole), ni superutilisateur ni propriétaire des tables : il ne
-- peut ni désactiver un déclencheur, ni effacer le journal de modération, ni lancer un programme par `COPY … PROGRAM`.
--   - Lecture et écriture des lignes de toutes les tables, et de celles que créeront les migrations suivantes
--     (privilèges par défaut du rôle qui migre).
--   - Journal de modération : lecture et ajout seulement.
--   - Version des migrations : lecture seule ; ni TRUNCATE, ni déclencheur, ni création dans le schéma.
-- Le rôle est créé sans connexion : `colec-server migrate` lui donne son mot de passe quand POSTGRES_APP_PASSWORD est
-- posée ; sinon, le serveur reste sur le rôle de DATABASE_URL (développement, tests). Un rôle vaut pour tout le serveur
-- PostgreSQL : il peut déjà exister. Le rôle qui migre doit pouvoir en créer un (superutilisateur, ou CREATEROLE).
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'colec_app') THEN
        CREATE ROLE colec_app NOLOGIN;
    END IF;
    EXECUTE format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO colec_app', current_database());
END
$$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO colec_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO colec_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO colec_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO colec_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO colec_app;

REVOKE UPDATE, DELETE ON moderation_log FROM colec_app;
REVOKE INSERT, UPDATE, DELETE ON schema_migrations FROM colec_app;

-- Purge du journal de modération (RunRetention) : `before` est la plus ancienne date gardée, ramenée à deux ans au plus
-- tard (730 jours, model.RetainModerationLog) : le serveur ne peut rien effacer de plus récent, quelle que soit la date
-- qu'il donne. Renvoie le nombre d'entrées effacées.
CREATE FUNCTION purge_moderation_log(before TIMESTAMPTZ) RETURNS BIGINT
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    purged BIGINT;
BEGIN
    PERFORM set_config('colec.retention', 'on', true);
    DELETE FROM public.moderation_log WHERE created_at < least(before, now() - interval '730 days');
    GET DIAGNOSTICS purged = ROW_COUNT;
    PERFORM set_config('colec.retention', '', true);
    RETURN purged;
END;
$$;
REVOKE ALL ON FUNCTION purge_moderation_log(TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purge_moderation_log(TIMESTAMPTZ) TO colec_app;
