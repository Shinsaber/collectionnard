package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/review"
	"github.com/shinsaber/colec/internal/validator"
)

// ── Export ──────────────────────────────────────────────────────────

// ExportCatalog reads the whole catalogue in one repeatable-read snapshot,
// every list sorted by id (stable diffs between two exports).
func (s *PgStore) ExportCatalog(ctx context.Context) (*model.CatalogExport, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	now := time.Now().UTC().Truncate(time.Second)
	out := &model.CatalogExport{Format: model.CatalogFormat, Version: model.ExportVersion, ExportedAt: &now}

	if out.ReviewTypes, err = exportReviewTypes(ctx, tx); err != nil {
		return nil, err
	}
	metas, err := exportMetaTypes(ctx, tx, "item_types")
	if err != nil {
		return nil, err
	}
	orders, reviewTypes, err := exportItemTypeSettings(ctx, tx)
	if err != nil {
		return nil, err
	}
	out.ItemTypes = make([]model.ExportItemType, len(metas))
	for i, m := range metas {
		o := orders[m.ID]
		out.ItemTypes[i] = model.ExportItemType{ExportMetaType: m, DisplayOrder: &o, ReviewTypeID: reviewTypes[m.ID]}
	}
	cts, err := exportMetaTypes(ctx, tx, "collection_types")
	if err != nil {
		return nil, err
	}
	allowed, err := exportJunction(ctx, tx, "collection_type_item_types")
	if err != nil {
		return nil, err
	}
	out.CollectionTypes = make([]model.ExportCollectionType, len(cts))
	for i, ct := range cts {
		out.CollectionTypes[i] = model.ExportCollectionType{ExportMetaType: ct, ItemTypeIDs: nonNil(allowed[ct.ID])}
	}
	rts, err := exportMetaTypes(ctx, tx, "relation_types")
	if err != nil {
		return nil, err
	}
	sources, err := exportJunction(ctx, tx, "relation_type_sources")
	if err != nil {
		return nil, err
	}
	targets, err := exportJunction(ctx, tx, "relation_type_targets")
	if err != nil {
		return nil, err
	}
	out.RelationTypes = make([]model.ExportRelationType, len(rts))
	for i, rt := range rts {
		out.RelationTypes[i] = model.ExportRelationType{
			ExportMetaType:    rt,
			SourceItemTypeIDs: nonNil(sources[rt.ID]),
			TargetItemTypeIDs: nonNil(targets[rt.ID]),
		}
	}

	tags, err := exportTags(ctx, tx)
	if err != nil {
		return nil, err
	}
	rows, err := tx.Query(ctx, `SELECT id, item_type_id, attributes FROM items ORDER BY id`)
	if err != nil {
		return nil, err
	}
	out.Items, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (model.ExportItem, error) {
		var it model.ExportItem
		err := r.Scan(&it.ID, &it.ItemTypeID, &it.Attributes)
		if it.Tags = tags[it.ID]; it.Tags == nil {
			it.Tags = []string{} // an import of this file removes the tags added since
		}
		return it, err
	})
	if err != nil {
		return nil, err
	}

	rows, err = tx.Query(ctx, `
		SELECT id, relation_type_id, source_item_id, target_item_id, attributes
		FROM item_relations ORDER BY id`)
	if err != nil {
		return nil, err
	}
	out.Relations, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (model.ExportRelation, error) {
		var rel model.ExportRelation
		err := r.Scan(&rel.ID, &rel.RelationTypeID, &rel.SourceItemID, &rel.TargetItemID, &rel.Attributes)
		return rel, err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// metaTables is the whitelist of meta-type tables (their name is part of the SQL).
var metaTables = map[string]bool{"item_types": true, "collection_types": true, "relation_types": true, "review_types": true}

func exportMetaTypes(ctx context.Context, tx pgx.Tx, table string) ([]model.ExportMetaType, error) {
	if !metaTables[table] {
		return nil, fmt.Errorf("unknown meta-type table %q", table)
	}
	rows, err := tx.Query(ctx, `SELECT id, name, description, attributes_schema FROM `+table+` ORDER BY id`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (model.ExportMetaType, error) {
		var m model.ExportMetaType
		err := r.Scan(&m.ID, &m.Name, &m.Description, &m.AttributesSchema)
		return m, err
	})
}

// exportItemTypeSettings reads display_order and review_type_id of the item types.
func exportItemTypeSettings(ctx context.Context, tx pgx.Tx) (map[uuid.UUID]int, map[uuid.UUID]*uuid.UUID, error) {
	rows, err := tx.Query(ctx, `SELECT id, display_order, review_type_id FROM item_types`)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	orders, reviewTypes := map[uuid.UUID]int{}, map[uuid.UUID]*uuid.UUID{}
	for rows.Next() {
		var id uuid.UUID
		var o int
		var rt *uuid.UUID
		if err := rows.Scan(&id, &o, &rt); err != nil {
			return nil, nil, err
		}
		orders[id], reviewTypes[id] = o, rt
	}
	return orders, reviewTypes, rows.Err()
}

// junctionOwners whitelists the meta-type → item type junction tables and their owner column.
var junctionOwners = map[string]string{
	"relation_type_sources":      "relation_type_id",
	"relation_type_targets":      "relation_type_id",
	"collection_type_item_types": "collection_type_id",
}

// exportJunction reads a junction table of junctionOwners, by owner.
func exportJunction(ctx context.Context, tx pgx.Tx, table string) (map[uuid.UUID][]uuid.UUID, error) {
	owner, ok := junctionOwners[table]
	if !ok {
		return nil, fmt.Errorf("unknown junction table %q", table)
	}
	rows, err := tx.Query(ctx, `SELECT `+owner+`, item_type_id FROM `+table+` ORDER BY `+owner+`, item_type_id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[uuid.UUID][]uuid.UUID{}
	for rows.Next() {
		var rt, it uuid.UUID
		if err := rows.Scan(&rt, &it); err != nil {
			return nil, err
		}
		out[rt] = append(out[rt], it)
	}
	return out, rows.Err()
}

// exportTags returns the sorted tag names of every item.
func exportTags(ctx context.Context, tx pgx.Tx) (map[uuid.UUID][]string, error) {
	rows, err := tx.Query(ctx, `
		SELECT it.item_id, t.name FROM item_tags it JOIN tags t ON t.id = it.tag_id
		ORDER BY it.item_id, t.name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[uuid.UUID][]string{}
	for rows.Next() {
		var id uuid.UUID
		var name string
		if err := rows.Scan(&id, &name); err != nil {
			return nil, err
		}
		out[id] = append(out[id], name)
	}
	return out, rows.Err()
}

func nonNil(ids []uuid.UUID) []uuid.UUID {
	if ids == nil {
		return []uuid.UUID{}
	}
	return ids
}

// ── Import ──────────────────────────────────────────────────────────

// outcome of one upsert.
type outcome int

const (
	unchanged outcome = iota
	created
	updated
)

func (o outcome) count(c *model.ImportCounts) {
	switch o {
	case created:
		c.Created++
	case updated:
		c.Updated++
	default:
		c.Unchanged++
	}
}

// importer runs one import inside a transaction. Each entity is written in
// its own savepoint: a failing row is reported and rolled back alone, so all
// the errors of a file are listed in one pass.
type importer struct {
	// reviewOutcomes: review types written by this import, for reviewTypeContexts.
	reviewOutcomes map[uuid.UUID]outcome
	s              *PgStore
	tx             pgx.Tx
	rep            *model.ImportReport
	// proposal: the payload comes from a proposal (origin of the actor). It changes attributes and tags, and creates;
	// the type of an item and the type or the ends of a relation are not its to change (audit S-031).
	proposal bool
	// retyped: index in the file of the existing items whose type changed, for checkRetyped.
	retyped map[uuid.UUID]int
}

func (s *PgStore) ImportCatalog(ctx context.Context, cat *model.CatalogExport, dryRun bool) (*model.ImportReport, error) {
	return s.importCatalog(ctx, cat, dryRun, nil, nil)
}

// importCatalog imports cat. `first` runs at the start of its transaction and
// `last` before the commit (accepting a proposal: what it changes is compared
// and locked, then its status changes with the import, or neither does). Their
// error rolls everything back; both may be nil.
func (s *PgStore) importCatalog(ctx context.Context, cat *model.CatalogExport, dryRun bool, first, last func(pgx.Tx) error) (*model.ImportReport, error) {
	rep := model.NewImportReport(dryRun)
	if cat.Format != model.CatalogFormat || cat.Version != model.ExportVersion {
		rep.Fail(model.EntityFile, -1, nil, fmt.Sprintf(
			"unsupported file: format %q version %d (expected %q version %d)",
			cat.Format, cat.Version, model.CatalogFormat, model.ExportVersion))
		return rep, nil
	}

	tx, err := s.begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if first != nil {
		if err := first(tx); err != nil {
			return nil, err
		}
	}
	im := &importer{s: s, tx: tx, rep: rep, proposal: ActorFrom(ctx).Origin == OriginProposal, retyped: map[uuid.UUID]int{}}
	steps := []func(context.Context) error{
		func(ctx context.Context) error { return im.reviewTypes(ctx, cat.ReviewTypes) },
		func(ctx context.Context) error {
			return im.itemTypes(ctx, cat.ItemTypes)
		},
		func(ctx context.Context) error {
			return im.collectionTypes(ctx, cat.CollectionTypes)
		},
		func(ctx context.Context) error { return im.relationTypes(ctx, cat.RelationTypes) },
		func(ctx context.Context) error { return im.reviewTypeContexts(ctx, cat.ReviewTypes) },
		func(ctx context.Context) error { return im.items(ctx, cat.Items) },
		func(ctx context.Context) error { return im.relations(ctx, cat.Relations) },
		im.checkRetyped,
	}
	for _, step := range steps {
		if err := step(ctx); err != nil {
			return nil, err
		}
	}

	if len(rep.Errors) > 0 || dryRun {
		return rep, nil // deferred rollback
	}
	if last != nil {
		if err := last(tx); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	rep.Applied = true
	return rep, nil
}

// row runs fn in a savepoint. A database error of the row (constraint…) is
// reported and returns ok=false; a failure of the savepoint itself is fatal.
func (im *importer) row(ctx context.Context, entity string, index int, id uuid.UUID,
	fn func(tx pgx.Tx) (outcome, error)) (outcome, bool, error) {
	return im.savepoint(ctx, func(message string) { im.rep.Fail(entity, index, &id, message) }, fn)
}

// savepoint is row with its own way to report the error.
func (im *importer) savepoint(ctx context.Context, fail func(message string),
	fn func(tx pgx.Tx) (outcome, error)) (outcome, bool, error) {
	sp, err := im.tx.Begin(ctx)
	if err != nil {
		return 0, false, err
	}
	o, err := fn(sp)
	if err != nil {
		if rbErr := sp.Rollback(ctx); rbErr != nil {
			return 0, false, rbErr
		}
		fail(describeDBError(err))
		return 0, false, nil
	}
	if err := sp.Commit(ctx); err != nil {
		return 0, false, err
	}
	return o, true, nil
}

// rowError is a validation failure detected before writing.
type rowError string

func (e rowError) Error() string { return string(e) }

// describeDBError turns a constraint violation into a short English message.
func describeDBError(err error) string {
	var re rowError
	if errors.As(err, &re) {
		return string(re)
	}
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		switch pg.Code {
		case "23505":
			if strings.Contains(pg.ConstraintName, "name") {
				return "name already used by another entity with a different id"
			}
			return "an equivalent entity already exists with a different id (" + pg.ConstraintName + ")"
		case "23503":
			return "references an unknown entity (" + pg.ConstraintName + ")"
		case "23502", "22P02", "23514":
			return "invalid value: " + pg.Message
		}
		return pg.Message
	}
	return err.Error()
}

// upsert executes an INSERT … ON CONFLICT (id) DO UPDATE … WHERE <changed>
// RETURNING (xmax = 0): no row means the stored entity is already identical.
func upsert(ctx context.Context, tx pgx.Tx, sql string, args ...any) (outcome, error) {
	var inserted bool
	err := tx.QueryRow(ctx, sql, args...).Scan(&inserted)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return unchanged, nil
	case err != nil:
		return 0, err
	case inserted:
		return created, nil
	}
	return updated, nil
}

func emptyObject(raw json.RawMessage) json.RawMessage {
	if len(strings.TrimSpace(string(raw))) == 0 || string(raw) == "null" {
		return json.RawMessage(`{}`)
	}
	return raw
}

// collectionTypes upserts the collection types; item_type_ids absent keeps the stored
// list, an empty array allows every item type.
func (im *importer) collectionTypes(ctx context.Context, list []model.ExportCollectionType) error {
	const sql = `
		INSERT INTO collection_types (id, name, description, attributes_schema) VALUES ($1, $2, $3, $4)
		ON CONFLICT (id) DO UPDATE SET
			name = EXCLUDED.name, description = EXCLUDED.description,
			attributes_schema = EXCLUDED.attributes_schema
		WHERE (collection_types.name, collection_types.description, collection_types.attributes_schema)
			IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.description, EXCLUDED.attributes_schema)
		RETURNING (xmax = 0)`
	for i, ct := range list {
		o, ok, err := im.row(ctx, model.EntityCollectionTypes, i, ct.ID, func(tx pgx.Tx) (outcome, error) {
			if err := checkMeta(ct.ExportMetaType); err != nil {
				return 0, err
			}
			o, err := upsert(ctx, tx, sql, ct.ID, ct.Name, ct.Description, emptyObject(ct.AttributesSchema))
			if err != nil || ct.ItemTypeIDs == nil {
				return o, err
			}
			current, err := uuidColumn(ctx, tx,
				`SELECT item_type_id FROM collection_type_item_types WHERE collection_type_id = $1`, ct.ID)
			if err != nil || sameUUIDs(current, ct.ItemTypeIDs) {
				return o, err
			}
			if err := setCollectionTypeItemTypes(ctx, tx, ct.ID, ct.ItemTypeIDs); err != nil {
				if errors.Is(err, ErrNotFound) {
					return 0, rowError("item_type_ids: unknown item type")
				}
				return 0, err
			}
			if o == unchanged {
				o = updated
			}
			return o, nil
		})
		if err != nil {
			return err
		}
		if ok {
			o.count(im.rep.Counts[model.EntityCollectionTypes])
		}
	}
	return nil
}

// itemTypes upserts the item types; an absent display_order keeps the stored one (100 if new).
func (im *importer) itemTypes(ctx context.Context, list []model.ExportItemType) error {
	const sql = `
		INSERT INTO item_types (id, name, description, attributes_schema, display_order, review_type_id)
		VALUES ($1, $2, $3, $4, COALESCE($5, 100), $6)
		ON CONFLICT (id) DO UPDATE SET
			name = EXCLUDED.name, description = EXCLUDED.description,
			attributes_schema = EXCLUDED.attributes_schema,
			display_order = COALESCE($5, item_types.display_order),
			review_type_id = COALESCE($6, item_types.review_type_id)
		WHERE (item_types.name, item_types.description, item_types.attributes_schema, item_types.display_order,
				item_types.review_type_id)
			IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.description, EXCLUDED.attributes_schema,
				COALESCE($5, item_types.display_order), COALESCE($6, item_types.review_type_id))
		RETURNING (xmax = 0)`
	for i, it := range list {
		o, ok, err := im.row(ctx, model.EntityItemTypes, i, it.ID, func(tx pgx.Tx) (outcome, error) {
			if err := checkMeta(it.ExportMetaType); err != nil {
				return 0, err
			}
			return upsert(ctx, tx, sql, it.ID, it.Name, it.Description, emptyObject(it.AttributesSchema), it.DisplayOrder, it.ReviewTypeID)
		})
		if err != nil {
			return err
		}
		if ok {
			o.count(im.rep.Counts[model.EntityItemTypes])
		}
	}
	return nil
}

// reviewTypes upserts the review types; their context relations are written by
// reviewTypeContexts, once the relation types of the same file exist.
func (im *importer) reviewTypes(ctx context.Context, list []model.ExportReviewType) error {
	const sql = `
		INSERT INTO review_types (id, name, description, attributes_schema, context_label) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (id) DO UPDATE SET
			name = EXCLUDED.name, description = EXCLUDED.description, attributes_schema = EXCLUDED.attributes_schema,
			context_label = EXCLUDED.context_label
		WHERE (review_types.name, review_types.description, review_types.attributes_schema, review_types.context_label)
			IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.description, EXCLUDED.attributes_schema, EXCLUDED.context_label)
		RETURNING (xmax = 0)`
	im.reviewOutcomes = map[uuid.UUID]outcome{}
	for i, t := range list {
		o, ok, err := im.row(ctx, model.EntityReviewTypes, i, t.ID, func(tx pgx.Tx) (outcome, error) {
			if err := checkMeta(t.ExportMetaType); err != nil {
				return 0, err
			}
			if err := review.CheckSchema(emptyObject(t.AttributesSchema)); err != nil {
				return 0, rowError("attributes_schema: " + err.Error())
			}
			if err := review.CheckContextLabel(t.ContextLabel); err != nil {
				return 0, rowError("context_label: " + err.Error())
			}
			return upsert(ctx, tx, sql, t.ID, t.Name, t.Description, emptyObject(t.AttributesSchema), contextLabel(t.ContextLabel))
		})
		if err != nil {
			return err
		}
		if ok {
			im.reviewOutcomes[t.ID] = o
			o.count(im.rep.Counts[model.EntityReviewTypes])
		}
	}
	return nil
}

// reviewTypeContexts replaces the context relations of the review types written
// by reviewTypes (absent list: kept). A type counted unchanged becomes updated.
func (im *importer) reviewTypeContexts(ctx context.Context, list []model.ExportReviewType) error {
	for _, t := range list {
		o, written := im.reviewOutcomes[t.ID]
		if !written || t.ContextRelationTypeIDs == nil {
			continue
		}
		changed, err := setReviewTypeContexts(ctx, im.tx, t.ID, t.ContextRelationTypeIDs)
		if err != nil {
			return err
		}
		if changed && o == unchanged {
			c := im.rep.Counts[model.EntityReviewTypes]
			c.Unchanged--
			c.Updated++
		}
	}
	return nil
}

// exportReviewTypes reads the review types with their context relations.
func exportReviewTypes(ctx context.Context, tx pgx.Tx) ([]model.ExportReviewType, error) {
	rows, err := tx.Query(ctx, `SELECT t.id, t.name, t.description, t.attributes_schema, t.context_label,
		COALESCE((SELECT array_agg(j.relation_type_id ORDER BY j.relation_type_id)
			FROM review_type_context_relations j WHERE j.review_type_id = t.id), '{}')
		FROM review_types t ORDER BY t.id`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (model.ExportReviewType, error) {
		var t model.ExportReviewType
		err := r.Scan(&t.ID, &t.Name, &t.Description, &t.AttributesSchema, &t.ContextLabel, &t.ContextRelationTypeIDs)
		if len(t.ContextRelationTypeIDs) == 0 {
			t.ContextRelationTypeIDs = nil
		}
		return t, err
	})
}

func checkMeta(m model.ExportMetaType) error {
	if m.ID == uuid.Nil {
		return rowError("id is required")
	}
	if strings.TrimSpace(m.Name) == "" {
		return rowError("name is required")
	}
	if err := validator.CheckSchema(emptyObject(m.AttributesSchema)); err != nil {
		return rowError("attributes_schema: " + err.Error())
	}
	return nil
}

func (im *importer) relationTypes(ctx context.Context, list []model.ExportRelationType) error {
	const sql = `
		INSERT INTO relation_types (id, name, description, attributes_schema) VALUES ($1, $2, $3, $4)
		ON CONFLICT (id) DO UPDATE SET
			name = EXCLUDED.name, description = EXCLUDED.description,
			attributes_schema = EXCLUDED.attributes_schema
		WHERE (relation_types.name, relation_types.description, relation_types.attributes_schema)
			IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.description, EXCLUDED.attributes_schema)
		RETURNING (xmax = 0)`
	for i, rt := range list {
		o, ok, err := im.row(ctx, model.EntityRelationTypes, i, rt.ID, func(tx pgx.Tx) (outcome, error) {
			if err := checkMeta(rt.ExportMetaType); err != nil {
				return 0, err
			}
			if err := model.CheckSortKeys(rt.AttributesSchema); err != nil {
				return 0, rowError("attributes_schema: " + err.Error())
			}
			if len(rt.SourceItemTypeIDs) == 0 || len(rt.TargetItemTypeIDs) == 0 {
				return 0, rowError("source_item_type_ids and target_item_type_ids must not be empty")
			}
			o, err := upsert(ctx, tx, sql, rt.ID, rt.Name, rt.Description, emptyObject(rt.AttributesSchema))
			if err != nil {
				return 0, err
			}
			for _, j := range []struct {
				table string
				ids   []uuid.UUID
			}{{"relation_type_sources", rt.SourceItemTypeIDs}, {"relation_type_targets", rt.TargetItemTypeIDs}} {
				changed, err := replaceJunction(ctx, tx, j.table, rt.ID, j.ids)
				if err != nil {
					return 0, err
				}
				if changed && o == unchanged {
					o = updated
				}
			}
			return o, nil
		})
		if err != nil {
			return err
		}
		if ok {
			o.count(im.rep.Counts[model.EntityRelationTypes])
		}
	}
	return nil
}

// replaceJunction sets the item types of a relation type side, reporting
// whether the stored set differed.
func replaceJunction(ctx context.Context, tx pgx.Tx, table string, rtID uuid.UUID, ids []uuid.UUID) (bool, error) {
	current, err := uuidColumn(ctx, tx, `SELECT item_type_id FROM `+table+` WHERE relation_type_id = $1`, rtID)
	if err != nil {
		return false, err
	}
	if sameUUIDs(current, ids) {
		return false, nil
	}
	ids = slices.Compact(slices.SortedFunc(slices.Values(ids), func(a, b uuid.UUID) int {
		return strings.Compare(a.String(), b.String())
	}))
	if _, err := tx.Exec(ctx, `DELETE FROM `+table+` WHERE relation_type_id = $1`, rtID); err != nil {
		return false, err
	}
	return true, insertJunctions(ctx, tx, table, rtID, ids)
}

func uuidColumn(ctx context.Context, tx pgx.Tx, sql string, args ...any) ([]uuid.UUID, error) {
	rows, err := tx.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
}

func sameUUIDs(a, b []uuid.UUID) bool {
	key := func(ids []uuid.UUID) []string {
		out := make([]string, 0, len(ids))
		for _, id := range ids {
			out = append(out, id.String())
		}
		sort.Strings(out)
		return slices.Compact(out)
	}
	return slices.Equal(key(a), key(b))
}

// schemas reads every schema of a meta-type table as written so far in the transaction.
func (im *importer) schemas(ctx context.Context, table string) (map[uuid.UUID]json.RawMessage, error) {
	if !metaTables[table] {
		return nil, fmt.Errorf("unknown meta-type table %q", table)
	}
	rows, err := im.tx.Query(ctx, `SELECT id, attributes_schema FROM `+table)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[uuid.UUID]json.RawMessage{}
	for rows.Next() {
		var id uuid.UUID
		var schema json.RawMessage
		if err := rows.Scan(&id, &schema); err != nil {
			return nil, err
		}
		out[id] = schema
	}
	return out, rows.Err()
}

// validateAttrs checks attributes against a schema and renders the first
// violations as "attributes: /path: message".
func validateAttrs(schema, attrs json.RawMessage) error {
	err := validator.ValidateAttributes(schema, attrs)
	if err == nil {
		return nil
	}
	fields := validator.FormatValidationError(err)
	parts := make([]string, 0, len(fields))
	for path, msg := range fields {
		parts = append(parts, path+": "+msg)
	}
	sort.Strings(parts)
	return rowError("attributes: " + strings.Join(parts, "; "))
}

func (im *importer) items(ctx context.Context, list []model.ExportItem) error {
	schemas, err := im.schemas(ctx, "item_types")
	if err != nil {
		return err
	}
	ids := make([]uuid.UUID, len(list))
	for i, it := range list {
		ids[i] = it.ID
	}
	merged, err := mergedItems(ctx, im.tx, ids)
	if err != nil {
		return err
	}
	types, err := itemTypesOf(ctx, im.tx, ids)
	if err != nil {
		return err
	}
	const sql = `
		INSERT INTO items (id, item_type_id, attributes) VALUES ($1, $2, $3)
		ON CONFLICT (id) DO UPDATE SET item_type_id = EXCLUDED.item_type_id, attributes = EXCLUDED.attributes
		WHERE (items.item_type_id, items.attributes) IS DISTINCT FROM (EXCLUDED.item_type_id, EXCLUDED.attributes)
		RETURNING (xmax = 0)`
	for i, it := range list {
		o, ok, err := im.row(ctx, model.EntityItems, i, it.ID, func(tx pgx.Tx) (outcome, error) {
			if it.ID == uuid.Nil {
				return 0, rowError("id is required")
			}
			if _, gone := merged[it.ID]; gone {
				return unchanged, nil // a duplicate merged since: the file does not bring it back
			}
			schema, found := schemas[it.ItemTypeID]
			if !found {
				return 0, rowError("unknown item_type_id " + it.ItemTypeID.String())
			}
			current, exists := types[it.ID]
			retyped := exists && current != it.ItemTypeID
			if retyped && im.proposal {
				return 0, rowError("a proposal does not change the type of an existing item")
			}
			attrs := emptyObject(it.Attributes)
			if err := validateAttrs(schema, attrs); err != nil {
				return 0, err
			}
			o, err := upsert(ctx, tx, sql, it.ID, it.ItemTypeID, attrs)
			if err != nil {
				return 0, err
			}
			if retyped {
				im.retyped[it.ID] = i
			}
			if it.Tags == nil {
				return o, nil // the file says nothing of the tags: they stay
			}
			changed, err := im.s.replaceItemTags(ctx, tx, it.ID, it.Tags)
			if err != nil {
				return 0, err
			}
			if changed && o == unchanged {
				o = updated
			}
			return o, nil
		})
		if err != nil {
			return err
		}
		if ok {
			o.count(im.rep.Counts[model.EntityItems])
		}
	}
	return nil
}

// itemTypesOf returns the type of each of the given items that exists.
func itemTypesOf(ctx context.Context, tx pgx.Tx, ids []uuid.UUID) (map[uuid.UUID]uuid.UUID, error) {
	rows, err := tx.Query(ctx, `SELECT id, item_type_id FROM items WHERE id = ANY($1)`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[uuid.UUID]uuid.UUID{}
	for rows.Next() {
		var id, t uuid.UUID
		if err := rows.Scan(&id, &t); err != nil {
			return nil, err
		}
		out[id] = t
	}
	return out, rows.Err()
}

// checkRetyped refuses a change of type that leaves the item in a relation its new type does not allow: the relations
// of the file are checked one by one, the others only here.
func (im *importer) checkRetyped(ctx context.Context) error {
	if len(im.retyped) == 0 {
		return nil
	}
	ids := slices.Collect(maps.Keys(im.retyped))
	misfits, err := uuidColumn(ctx, im.tx, `
		SELECT DISTINCT i.id FROM items i JOIN item_relations r ON i.id IN (r.source_item_id, r.target_item_id)
		WHERE i.id = ANY($1) AND NOT CASE WHEN r.source_item_id = i.id
			THEN EXISTS (SELECT 1 FROM relation_type_sources s WHERE s.relation_type_id = r.relation_type_id AND s.item_type_id = i.item_type_id)
			ELSE EXISTS (SELECT 1 FROM relation_type_targets t WHERE t.relation_type_id = r.relation_type_id AND t.item_type_id = i.item_type_id)
		END ORDER BY i.id`, ids)
	if err != nil {
		return err
	}
	for _, id := range misfits {
		im.rep.Fail(model.EntityItems, im.retyped[id], &id, "the new item type is not allowed by an existing relation of the item")
	}
	return nil
}

// replaceItemTags makes the tag set of an item exactly names (normalised like
// upsertItemTags), reporting whether it changed.
func (s *PgStore) replaceItemTags(ctx context.Context, tx pgx.Tx, itemID uuid.UUID, names []string) (bool, error) {
	want := model.CleanTags(names)

	rows, err := tx.Query(ctx, `
		SELECT t.name FROM item_tags it JOIN tags t ON t.id = it.tag_id
		WHERE it.item_id = $1 ORDER BY t.name`, itemID)
	if err != nil {
		return false, err
	}
	current, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return false, err
	}
	if slices.Equal(current, want) {
		return false, nil
	}
	if _, err := tx.Exec(ctx, `DELETE FROM item_tags WHERE item_id = $1`, itemID); err != nil {
		return false, err
	}
	return true, s.upsertItemTags(ctx, tx, itemID, want)
}

// relationRules are the allowed source / target item types of each relation type.
type relationRules struct {
	schema           json.RawMessage
	sources, targets map[uuid.UUID]bool
}

func (im *importer) relationRules(ctx context.Context) (map[uuid.UUID]*relationRules, error) {
	schemas, err := im.schemas(ctx, "relation_types")
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]*relationRules, len(schemas))
	for id, schema := range schemas {
		out[id] = &relationRules{schema: schema, sources: map[uuid.UUID]bool{}, targets: map[uuid.UUID]bool{}}
	}
	for _, side := range []string{"relation_type_sources", "relation_type_targets"} {
		rows, err := im.tx.Query(ctx, `SELECT relation_type_id, item_type_id FROM `+side)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var rt, it uuid.UUID
			if err := rows.Scan(&rt, &it); err != nil {
				rows.Close()
				return nil, err
			}
			if r := out[rt]; r != nil {
				if side == "relation_type_sources" {
					r.sources[it] = true
				} else {
					r.targets[it] = true
				}
			}
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}
	return out, nil
}

// relationEnds returns the type, source and target of each of the given relations that exists.
func relationEnds(ctx context.Context, tx pgx.Tx, ids []uuid.UUID) (map[uuid.UUID][3]uuid.UUID, error) {
	rows, err := tx.Query(ctx, `SELECT id, relation_type_id, source_item_id, target_item_id FROM item_relations WHERE id = ANY($1)`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[uuid.UUID][3]uuid.UUID{}
	for rows.Next() {
		var id uuid.UUID
		var e [3]uuid.UUID
		if err := rows.Scan(&id, &e[0], &e[1], &e[2]); err != nil {
			return nil, err
		}
		out[id] = e
	}
	return out, rows.Err()
}

func (im *importer) relations(ctx context.Context, list []model.ExportRelation) error {
	if len(list) == 0 {
		return nil
	}
	rules, err := im.relationRules(ctx)
	if err != nil {
		return err
	}
	ends := make([]uuid.UUID, 0, 2*len(list))
	for _, rel := range list {
		ends = append(ends, rel.SourceItemID, rel.TargetItemID)
	}
	merged, err := mergedItems(ctx, im.tx, ends)
	if err != nil {
		return err
	}
	itemTypes, err := itemTypesOf(ctx, im.tx, append(ends, slices.Collect(maps.Values(merged))...))
	if err != nil {
		return err
	}
	ids := make([]uuid.UUID, len(list))
	for i, rel := range list {
		ids[i] = rel.ID
	}
	stored, err := relationEnds(ctx, im.tx, ids)
	if err != nil {
		return err
	}

	const sql = `
		INSERT INTO item_relations (id, relation_type_id, source_item_id, target_item_id, attributes)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (id) DO UPDATE SET
			relation_type_id = EXCLUDED.relation_type_id, source_item_id = EXCLUDED.source_item_id,
			target_item_id = EXCLUDED.target_item_id, attributes = EXCLUDED.attributes
		WHERE (item_relations.relation_type_id, item_relations.source_item_id,
		       item_relations.target_item_id, item_relations.attributes)
			IS DISTINCT FROM (EXCLUDED.relation_type_id, EXCLUDED.source_item_id,
			                  EXCLUDED.target_item_id, EXCLUDED.attributes)
		RETURNING (xmax = 0)`
	for i, rel := range list {
		id, linked := rel.ID, model.RelationEnds{RelationTypeID: rel.RelationTypeID, SourceItemID: rel.SourceItemID, TargetItemID: rel.TargetItemID}
		fail := func(message string) { im.rep.FailRelation(i, &id, linked, message) }
		o, ok, err := im.savepoint(ctx, fail, func(tx pgx.Tx) (outcome, error) {
			if rel.ID == uuid.Nil {
				return 0, rowError("id is required")
			}
			if len(merged) > 0 {
				moved, known, err := mergedRelation(ctx, tx, rel, merged)
				if err != nil || known {
					return unchanged, err
				}
				rel = moved
			}
			ends := [3]uuid.UUID{rel.RelationTypeID, rel.SourceItemID, rel.TargetItemID}
			if current, exists := stored[rel.ID]; exists && current != ends && im.proposal {
				return 0, rowError("a proposal does not change the type nor the ends of an existing relation")
			}
			r := rules[rel.RelationTypeID]
			if r == nil {
				return 0, rowError("unknown relation_type_id " + rel.RelationTypeID.String())
			}
			srcType, ok := itemTypes[rel.SourceItemID]
			if !ok {
				return 0, rowError("unknown source_item_id " + rel.SourceItemID.String())
			}
			dstType, ok := itemTypes[rel.TargetItemID]
			if !ok {
				return 0, rowError("unknown target_item_id " + rel.TargetItemID.String())
			}
			if !r.sources[srcType] {
				return 0, rowError("source item type is not allowed by this relation type")
			}
			if !r.targets[dstType] {
				return 0, rowError("target item type is not allowed by this relation type")
			}
			attrs := emptyObject(rel.Attributes)
			if err := validateAttrs(r.schema, attrs); err != nil {
				return 0, err
			}
			return upsert(ctx, tx, sql, rel.ID, rel.RelationTypeID, rel.SourceItemID, rel.TargetItemID, attrs)
		})
		if err != nil {
			return err
		}
		if ok {
			o.count(im.rep.Counts[model.EntityRelations])
		}
	}
	return nil
}
