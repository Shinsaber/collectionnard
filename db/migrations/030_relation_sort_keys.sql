-- Migration 030 : rang des relations par l'extension `x-sort` (audit C-008, lot F de
-- docs/phases/correctifs-audit-2026-11.md).
--
-- Le tri des relations lisait une clé d'attribut nommée `order` ; il lit désormais la liste des propriétés
-- que le schéma du type nomme dans `x-sort`. Un type dont la propriété `order` (numérique) rangeait les
-- relations et qui n'a pas de `x-sort` reçoit `["order"]` : il garde son tri, qu'il vienne d'un paquet ou
-- d'un admin. Aucun type n'est nommé.
--
-- La copie de référence d'un type installé depuis un paquet (`meta_type_origins.base`) reçoit la même
-- valeur : le changement vient du socle, pas de l'instance. Sans cela, la fusion de la version suivante du
-- paquet verrait une modification locale et concaténerait les deux listes (`["order", "disc", "position"]`).

UPDATE relation_types
SET attributes_schema = jsonb_set(attributes_schema, '{x-sort}', '["order"]')
WHERE attributes_schema -> 'properties' -> 'order' ->> 'type' IN ('integer', 'number')
  AND NOT attributes_schema ? 'x-sort';

UPDATE meta_type_origins
SET base = jsonb_set(base, '{attributes_schema,x-sort}', '["order"]')
WHERE kind = 'relation_types'
  AND base -> 'attributes_schema' -> 'properties' -> 'order' ->> 'type' IN ('integer', 'number')
  AND NOT base -> 'attributes_schema' ? 'x-sort';

---- create above / drop below ----

-- Retire `["order"]` partout, y compris là où un admin l'aurait posé lui-même depuis.
UPDATE relation_types
SET attributes_schema = attributes_schema - 'x-sort'
WHERE attributes_schema -> 'x-sort' = '["order"]';

UPDATE meta_type_origins
SET base = jsonb_set(base, '{attributes_schema}', (base -> 'attributes_schema') - 'x-sort')
WHERE kind = 'relation_types'
  AND base -> 'attributes_schema' -> 'x-sort' = '["order"]';
