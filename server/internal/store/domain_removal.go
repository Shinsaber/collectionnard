package store

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/domains"
	"github.com/shinsaber/colec/internal/model"
)

// removeValueSQL takes the property $2 away from the values of the instances of
// the type $1. A review keeps the mean of its other criteria; without any left,
// it becomes a global rating.
var removeValueSQL = map[string]string{
	model.EntityItemTypes: `UPDATE items SET attributes = attributes - $2::text
		WHERE item_type_id = $1 AND attributes ? $2::text`,
	model.EntityRelationTypes: `UPDATE item_relations SET attributes = attributes - $2::text
		WHERE relation_type_id = $1 AND attributes ? $2::text`,
	model.EntityCollectionTypes: `UPDATE collection_items ci SET attributes = ci.attributes - $2::text
		FROM collections c WHERE c.id = ci.collection_id AND c.collection_type_id = $1 AND ci.attributes ? $2::text`,
	model.EntityReviewTypes: `UPDATE reviews SET
			criteria = NULLIF(criteria - $2::text, '{}'::jsonb),
			review_type_id = CASE WHEN criteria - $2::text = '{}'::jsonb THEN NULL ELSE review_type_id END,
			rating = COALESCE((SELECT round(avg(e.value::numeric), 1) FROM jsonb_each_text(criteria - $2::text) e), rating)
		WHERE review_type_id = $1 AND criteria ? $2::text`,
}

// forgetPropertySQL clears the collection settings that name a removed
// property: a default sort by it, a hidden field.
var forgetPropertySQL = map[string]string{
	model.EntityItemTypes: `UPDATE collections SET default_sort = ''
		WHERE default_sort IN ('attr.' || $2::text, '-attr.' || $2::text) AND id IN (
			SELECT collection_id FROM collection_item_types WHERE item_type_id = $1
			UNION
			SELECT c.id FROM collections c
			JOIN collection_type_item_types j ON j.collection_type_id = c.collection_type_id WHERE j.item_type_id = $1)`,
	model.EntityCollectionTypes: `UPDATE collections SET hidden_fields = array_remove(hidden_fields, $2::text)
		WHERE collection_type_id = $1 AND $2::text = ANY(hidden_fields)`,
}

// applyRemovals removes the values of the properties the package took away and
// counts, in the entry of each type, the instances that had one.
func applyRemovals(ctx context.Context, tx pgx.Tx, plan *domains.Plan, rep *model.DomainInstallReport) error {
	for _, r := range plan.Removals {
		kind := plan.Kinds[r.Type]
		tag, err := tx.Exec(ctx, removeValueSQL[kind], r.Type, r.Property)
		if err != nil {
			return err
		}
		if sql := forgetPropertySQL[kind]; sql != "" {
			if _, err := tx.Exec(ctx, sql, r.Type, r.Property); err != nil {
				return err
			}
		}
		for i := range rep.Entries {
			if rep.Entries[i].ID != r.Type {
				continue
			}
			for j := range rep.Entries[i].Removed {
				if rep.Entries[i].Removed[j].Property == r.Property {
					rep.Entries[i].Removed[j].Instances = int(tag.RowsAffected())
				}
			}
		}
	}
	return nil
}
