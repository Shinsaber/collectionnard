-- =============================================================================
-- Collectionnard — Requêtes de démonstration
-- =============================================================================
-- Ce que le modèle permet de demander en SQL, sur le jeu de données « Breaking Bad » (seed.sql), avec psql :
--   psql "$DATABASE_URL" -f db/queries_test.sql
-- Le test d'intégration TestDemonstrationQueries les exécute toutes et exige au moins une ligne de chacune : une clé ou
-- un type renommé dans un paquet le fait échouer.
--
-- Un titre est un texte par langue ({"fr": …, "en": …}) : `attributes #>> '{title,fr}'`.
-- =============================================================================


-- Q1. Les items d'un type, avec leurs attributs : tous les épisodes.
SELECT
    i.id,
    COALESCE(i.attributes #>> '{title,fr}', i.attributes #>> '{title,en}') AS title,
    (i.attributes->>'duration')::int AS minutes
FROM items i
JOIN item_types it ON it.id = i.item_type_id
WHERE it.name = 'Episode'
ORDER BY title;


-- Q2. Traversée du graphe, Série → Saison → Épisode. Le rang se lit sur le lien, jamais sur l'item.
SELECT
    series.attributes #>> '{title,en}'  AS series,
    (r1.attributes->>'order')::int      AS season,
    (r2.attributes->>'number')::int     AS episode,
    ep.attributes #>> '{title,en}'      AS title
FROM items series
JOIN item_relations r1  ON r1.source_item_id = series.id
JOIN relation_types rt1 ON rt1.id = r1.relation_type_id AND rt1.name = 'contains_season'
JOIN item_relations r2  ON r2.source_item_id = r1.target_item_id
JOIN relation_types rt2 ON rt2.id = r2.relation_type_id AND rt2.name = 'contains_episode'
JOIN items ep           ON ep.id = r2.target_item_id
WHERE series.attributes #>> '{title,en}' = 'Breaking Bad'
ORDER BY season, episode;


-- Q3. Autre chemin vers les mêmes épisodes, Série → Édition vidéo → Épisode.
SELECT
    dvd.attributes #>> '{title,fr}'  AS release,
    (r2.attributes->>'disc')::int    AS disc,
    (r2.attributes->>'track')::int   AS track,
    ep.attributes #>> '{title,en}'   AS title
FROM items series
JOIN item_relations r1  ON r1.source_item_id = series.id
JOIN relation_types rt1 ON rt1.id = r1.relation_type_id AND rt1.name = 'released_as'
JOIN items dvd          ON dvd.id = r1.target_item_id
JOIN item_relations r2  ON r2.source_item_id = dvd.id
JOIN relation_types rt2 ON rt2.id = r2.relation_type_id AND rt2.name = 'includes_episode'
JOIN items ep           ON ep.id = r2.target_item_id
WHERE series.attributes #>> '{title,en}' = 'Breaking Bad'
ORDER BY disc, track;


-- Q4. Multi-chemin : par où accède-t-on à l'épisode « Pilot » ?
SELECT
    rt.name                         AS relation,
    it.name                         AS from_type,
    parent.attributes #>> '{title,fr}' AS from_title,
    r.attributes                    AS rank
FROM items ep
JOIN item_relations r ON r.target_item_id = ep.id
JOIN relation_types rt ON rt.id = r.relation_type_id
JOIN items parent ON parent.id = r.source_item_id
JOIN item_types it ON it.id = parent.item_type_id
WHERE ep.attributes #>> '{title,en}' = 'Pilot'
ORDER BY rt.name;


-- Q5. Les collections d'un membre et leur contenu ; état et prix sont sur le lot, jamais sur l'item.
SELECT
    c.name                          AS collection,
    ct.name                         AS collection_type,
    i.attributes #>> '{title,fr}'   AS item,
    ci.quantity,
    ci.attributes                   AS lot
FROM collections c
JOIN collection_types ct ON ct.id = c.collection_type_id
JOIN users u ON u.id = c.user_id
JOIN collection_items ci ON ci.collection_id = c.id
JOIN items i ON i.id = ci.item_id
WHERE u.username = 'shinsaber'
ORDER BY c.name;


-- Q6. Recherche plein texte, sans accents et par préfixe, comme GET /items?search=.
SELECT it.name AS type, i.attributes->'title' AS title
FROM items i
JOIN item_types it ON it.id = i.item_type_id
WHERE i.search_tsv @@ to_tsquery('simple', f_unaccent('méth:*'));


-- Q7. Filtrer par tag.
SELECT i.attributes #>> '{title,fr}' AS title, array_agg(t.name ORDER BY t.name) AS tags
FROM items i
JOIN item_tags itg ON itg.item_id = i.id
JOIN tags t ON t.id = itg.tag_id
WHERE i.id IN (SELECT item_id FROM item_tags JOIN tags ON tags.id = tag_id WHERE tags.name = 'drama')
GROUP BY i.id;


-- Q8. Relations sortantes d'un item : à quoi est relié « Breaking Bad » ?
SELECT
    rt.name AS relation,
    it.name AS target_type,
    COALESCE(target.attributes #>> '{title,fr}', target.attributes->>'name') AS target,
    r.attributes
FROM items source
JOIN item_relations r ON r.source_item_id = source.id
JOIN relation_types rt ON rt.id = r.relation_type_id
JOIN items target ON target.id = r.target_item_id
JOIN item_types it ON it.id = target.item_type_id
WHERE source.attributes #>> '{title,en}' = 'Breaking Bad'
ORDER BY rt.name;


-- Q9. Les relations possibles depuis un type d'item.
SELECT rt.name AS relation, array_agg(DISTINCT target.name ORDER BY target.name) AS target_types
FROM relation_types rt
JOIN relation_type_sources s ON s.relation_type_id = rt.id
JOIN item_types source ON source.id = s.item_type_id
JOIN relation_type_targets t ON t.relation_type_id = rt.id
JOIN item_types target ON target.id = t.item_type_id
WHERE source.name = 'Series'
GROUP BY rt.name
ORDER BY rt.name;


-- Q10. Traversée récursive : tout le sous-graphe à partir de « Breaking Bad », sans boucler.
WITH RECURSIVE graph AS (
    SELECT i.id, 0 AS depth, ARRAY[i.id] AS path
    FROM items i
    JOIN item_types it ON it.id = i.item_type_id
    WHERE it.name = 'Series' AND i.attributes #>> '{title,en}' = 'Breaking Bad'
    UNION ALL
    SELECT r.target_item_id, g.depth + 1, g.path || r.target_item_id
    FROM graph g
    JOIN item_relations r ON r.source_item_id = g.id
    WHERE NOT r.target_item_id = ANY(g.path)
)
SELECT
    repeat('  ', g.depth) || COALESCE(i.attributes #>> '{title,fr}', i.attributes #>> '{title,en}', i.attributes->>'name') AS tree,
    it.name AS type
FROM graph g
JOIN items i ON i.id = g.id
JOIN item_types it ON it.id = i.item_type_id
ORDER BY g.path;
