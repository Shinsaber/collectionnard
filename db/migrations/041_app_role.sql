-- Migration 041 : rôle applicatif de PostgreSQL (audit S-021 du 2026-12-21).
--
-- Le serveur se connectait avec le rôle qui possède les tables, superutilisateur dans l'image officielle : il pouvait
-- désactiver le déclencheur qui garde le journal de modération en ajout seul, l'effacer en posant `colec.retention`, ou
-- lancer un programme par `COPY … PROGRAM`. Il prend désormais le rôle `colec_app` (dbmigrate.AppRole), ni
-- superutilisateur ni propriétaire :
--   - lecture et écriture des lignes de toutes les tables (et des tables à venir, créées par les migrations suivantes :
--     privilèges par défaut du rôle qui migre) ;
--   - le journal de modération : lecture et ajout seulement ; sa purge à deux ans (décision 7) passe par
--     `purge_moderation_log`, qui s'exécute avec les droits du propriétaire et ne remonte jamais en deçà de deux ans ;
--     une clé étrangère qui met à NULL l'auteur ou le modérateur d'un compte supprimé agit, elle, avec les droits du
--     propriétaire de la table ;
--   - la version des migrations : lecture seule ; ni TRUNCATE, ni déclencheur, ni création dans le schéma.
-- Le rôle est créé sans connexion : `colec-server migrate` lui donne son mot de passe et le droit de se connecter quand
-- POSTGRES_APP_PASSWORD est posée (compose) ; sinon, le serveur reste sur le rôle de DATABASE_URL (développement,
-- tests). Un rôle vaut pour tout le serveur PostgreSQL : il peut déjà exister (autre base du même serveur).
-- Le rôle qui migre doit pouvoir créer un rôle (superutilisateur dans l'image officielle, ou CREATEROLE).
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'colec_app') THEN
        CREATE ROLE colec_app NOLOGIN;
    END IF;
    EXECUTE format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO colec_app', current_database());
END
$$;

-- Personne d'autre que le propriétaire ne crée dans le schéma (déjà le cas depuis PostgreSQL 15 pour une base neuve).
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO colec_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO colec_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO colec_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO colec_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO colec_app;

REVOKE UPDATE, DELETE ON moderation_log FROM colec_app;
REVOKE INSERT, UPDATE, DELETE ON schema_version FROM colec_app;

-- Purge du journal de modération (RunRetention, store/retention.go) : `before` est la plus ancienne date gardée,
-- ramenée à deux ans au plus tard (730 jours, model.RetainModerationLog) : le rôle du serveur ne peut rien effacer de
-- plus récent, quelle que soit la date qu'il donne. Renvoie le nombre d'entrées effacées.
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

---- create above / drop below ----

DROP FUNCTION purge_moderation_log(TIMESTAMPTZ);
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE USAGE, SELECT ON SEQUENCES FROM colec_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM colec_app;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM colec_app;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM colec_app;
REVOKE USAGE ON SCHEMA public FROM colec_app;
DO $$
BEGIN
    EXECUTE format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM colec_app', current_database());
END
$$;
-- Le rôle lui-même reste : d'autres bases du même serveur peuvent s'en servir (DROP ROLE colec_app à la main sinon).
