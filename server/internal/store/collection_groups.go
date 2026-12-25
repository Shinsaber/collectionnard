package store

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
)

// Grouping a collection by parent (version 1.0, lot 6): the parents of an item
// are the sources of its composition relations (`x-completeness`), grouped by
// their item type. Nothing else tells which types group which.

// compositionRelations: the ids of the relation types that mark a composition.
const compositionRelations = `(SELECT id FROM relation_types WHERE attributes_schema -> 'x-completeness' = 'true'::jsonb)`

// compositionPlaces: the place of each child of a parent. Children of one type at
// the same full rank (every key of `x-sort`) are versions of one another, a
// volume and its collector: they fill one place, and any of them fills it. A
// child without a full rank has a place of its own. To be completed by a
// condition on ir.source_item_id.
const compositionPlaces = `SELECT ir.source_item_id AS parent, ir.target_item_id AS child, min(CASE
		WHEN jsonb_typeof(rt.attributes_schema -> 'x-sort') = 'array' AND jsonb_array_length(rt.attributes_schema -> 'x-sort') > 0
			AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(rt.attributes_schema -> 'x-sort') k
				WHERE jsonb_typeof(ir.attributes -> k) IS DISTINCT FROM 'number')
		THEN concat_ws('/', rt.id, t.item_type_id, (
			SELECT string_agg(trim_scale((ir.attributes ->> k.key)::numeric)::text, '/' ORDER BY k.pos)
			FROM jsonb_array_elements_text(rt.attributes_schema -> 'x-sort') WITH ORDINALITY k(key, pos)))
		ELSE ir.target_item_id::text END) AS place
	FROM item_relations ir
	JOIN relation_types rt ON rt.id = ir.relation_type_id AND rt.attributes_schema -> 'x-completeness' = 'true'::jsonb
	JOIN items t ON t.id = ir.target_item_id`

// LotGroup narrows the lots of a collection to one group.
type LotGroup struct {
	// Parent: the lots of its children, in the order of their rank (`x-sort`) unless a sort is given.
	Parent *uuid.UUID
	// WithoutParentOf: without Parent, the lots whose item has no parent of this item type.
	WithoutParentOf uuid.UUID
}

// join adds the group to the query of the lots (ci, i) and returns its joins.
func (g *LotGroup) join(q *itemQuery) string {
	if g == nil {
		return ""
	}
	if g.Parent == nil {
		q.add(fmt.Sprintf(`NOT EXISTS (SELECT 1 FROM item_relations r JOIN items p ON p.id = r.source_item_id
			WHERE r.target_item_id = i.id AND p.item_type_id = %s AND r.relation_type_id IN %s)`,
			q.arg(g.WithoutParentOf), compositionRelations))
		return ""
	}
	return fmt.Sprintf(` JOIN (SELECT o.child, min(o.pos) AS pos FROM (
			SELECT ir.target_item_id AS child, row_number() OVER (ORDER BY rt.name, %s, ir.created_at, ir.id) AS pos
			FROM item_relations ir JOIN relation_types rt ON rt.id = ir.relation_type_id
			WHERE ir.source_item_id = %s AND rt.id IN %s) o GROUP BY o.child) grp ON grp.child = i.id`,
		sortKeysOrder, q.arg(*g.Parent), compositionRelations)
}

// ListCollectionGroupings lists the item types of the parents of the items of
// a collection: the ways to group it.
func (s *PgStore) ListCollectionGroupings(ctx context.Context, collectionID uuid.UUID) ([]model.ItemType, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, name, description, attributes_schema, display_order, created_at, updated_at
		FROM item_types WHERE id IN (
			SELECT p.item_type_id FROM collection_items ci
			JOIN item_relations r ON r.target_item_id = ci.item_id AND r.relation_type_id IN `+compositionRelations+`
			JOIN items p ON p.id = r.source_item_id
			WHERE ci.collection_id = $1)
		ORDER BY display_order, name`, collectionID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (model.ItemType, error) {
		var it model.ItemType
		err := row.Scan(&it.ID, &it.Name, &it.Description, &it.AttributesSchema, &it.DisplayOrder, &it.CreatedAt, &it.UpdatedAt)
		return it, err
	})
}

// ListCollectionGroups lists every parent of item type parentType with a lot of
// the collection that matches f, unsorted (their labels are not known to SQL),
// and counts the matching lots without such a parent. Owned and Total count
// the places (compositionPlaces) filled by the whole collection and those of the
// catalogue, whatever f is.
func (s *PgStore) ListCollectionGroups(ctx context.Context, collectionID, parentType uuid.UUID, f CollectionItemFilters) ([]model.CollectionGroup, int, error) {
	q, err := lotQuery(collectionID, f)
	if err != nil {
		return nil, 0, err
	}
	typeArg, colArg := q.arg(parentType), q.arg(collectionID)
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`
		WITH comp AS %[1]s,
		shown AS (
			SELECT p.id AS parent, ci.id AS lot
			FROM collection_items ci
			JOIN items i ON i.id = ci.item_id
			JOIN item_relations r ON r.target_item_id = i.id AND r.relation_type_id IN (SELECT id FROM comp)
			JOIN items p ON p.id = r.source_item_id AND p.item_type_id = %[2]s
			WHERE %[3]s),
		found AS (SELECT parent, count(DISTINCT lot) AS lots FROM shown GROUP BY parent),
		places AS (%[5]s WHERE ir.source_item_id IN (SELECT parent FROM found) GROUP BY 1, 2)
		SELECT p.id, p.item_type_id, p.attributes, f.lots,
			count(DISTINCT pl.place) FILTER (WHERE EXISTS (
				SELECT 1 FROM collection_items o WHERE o.collection_id = %[4]s AND o.item_id = pl.child)),
			count(DISTINCT pl.place)
		FROM found f JOIN items p ON p.id = f.parent
		JOIN places pl ON pl.parent = p.id
		GROUP BY p.id, f.lots`, compositionRelations, typeArg, q.whereClause(), colArg, compositionPlaces), q.args...)
	if err != nil {
		return nil, 0, err
	}
	groups, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (model.CollectionGroup, error) {
		var g model.CollectionGroup
		err := row.Scan(&g.Item.ID, &g.Item.ItemTypeID, &g.Item.Attributes, &g.Lots, &g.Owned, &g.Total)
		return g, err
	})
	if err != nil {
		return nil, 0, err
	}

	f.Group = &LotGroup{WithoutParentOf: parentType}
	if q, err = lotQuery(collectionID, f); err != nil {
		return nil, 0, err
	}
	var without int
	f.Group.join(q)
	err = s.pool.QueryRow(ctx, `SELECT count(*) FROM collection_items ci JOIN items i ON i.id = ci.item_id WHERE `+
		q.whereClause(), q.args...).Scan(&without)
	return groups, without, err
}
