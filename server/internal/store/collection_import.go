package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
)

// ImportCollection restores a collection export into the account of userID.
// The target is the collection of the file when it belongs to the user
// (updated, and made exactly like the file: missing items are removed),
// otherwise a new collection (keeping the file id when it is free).
func (s *PgStore) ImportCollection(ctx context.Context, userID uuid.UUID, exp *model.CollectionExport, dryRun bool) (*model.ImportReport, error) {
	rep := model.NewCollectionImportReport(dryRun)
	if exp.Format != model.CollectionFormat || exp.Version != model.ExportVersion {
		rep.Fail(model.EntityFile, -1, nil, fmt.Sprintf(
			"unsupported file: format %q version %d (expected %q version %d)",
			exp.Format, exp.Version, model.CollectionFormat, model.ExportVersion))
		return rep, nil
	}
	if n := len(exp.Items); n > model.MaxImportEntries {
		rep.Fail(model.EntityFile, -1, nil, fmt.Sprintf("too many entries: %d (at most %d)", n, model.MaxImportEntries))
		return rep, nil
	}
	head := exp.Collection
	if head.Name == "" {
		rep.Fail(model.EntityCollection, -1, nil, "collection name is required")
		return rep, nil
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Collection type: by id, else by name.
	var ctID uuid.UUID
	var ctSchema json.RawMessage
	err = tx.QueryRow(ctx, `SELECT id, attributes_schema FROM collection_types WHERE id = $1`,
		head.CollectionType.ID).Scan(&ctID, &ctSchema)
	if errors.Is(err, pgx.ErrNoRows) && head.CollectionType.Name != "" {
		err = tx.QueryRow(ctx, `SELECT id, attributes_schema FROM collection_types WHERE name = $1`,
			head.CollectionType.Name).Scan(&ctID, &ctSchema)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		rep.Fail(model.EntityCollection, -1, nil, fmt.Sprintf("unknown collection type %q (%s)",
			head.CollectionType.Name, head.CollectionType.ID))
		return rep, nil
	}
	if err != nil {
		return nil, err
	}

	// Target collection.
	target := head.ID
	var owner uuid.UUID
	err = tx.QueryRow(ctx, `SELECT user_id FROM collections WHERE id = $1`, target).Scan(&owner)
	exists := err == nil
	switch {
	case errors.Is(err, pgx.ErrNoRows):
	case err != nil:
		return nil, err
	}
	if target == uuid.Nil || (exists && owner != userID) {
		target, exists = uuid.New(), false
	}
	name, err := freeCollectionName(ctx, tx, userID, target, head.Name)
	if err != nil {
		return nil, err
	}

	// An item type unknown to this instance does not group: the list stays plain.
	var groupBy *uuid.UUID
	if err := tx.QueryRow(ctx, `SELECT (SELECT id FROM item_types WHERE id = $1)`, head.GroupBy).Scan(&groupBy); err != nil {
		return nil, err
	}

	colCounts := rep.Counts[model.EntityCollection]
	if exists {
		o, err := upsert(ctx, tx, `
			UPDATE collections SET name = $2, description = $3, collection_type_id = $4, default_sort = $5, group_by = $6
			WHERE id = $1 AND (name, description, collection_type_id, default_sort, group_by) IS DISTINCT FROM ($2, $3, $4, $5, $6)
			RETURNING false`, target, name, head.Description, ctID, head.DefaultSort, groupBy)
		if err != nil {
			return nil, err
		}
		o.count(colCounts)
	} else {
		if _, err := tx.Exec(ctx, `
			INSERT INTO collections (id, user_id, collection_type_id, name, description, default_sort, group_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7)`, target, userID, ctID, name, head.Description, head.DefaultSort, groupBy); err != nil {
			return nil, err
		}
		colCounts.Created++
	}
	rep.CollectionID = &target

	// Accepted item types (P7-1b): those known here and allowed by the type.
	if _, err := tx.Exec(ctx, `DELETE FROM collection_item_types WHERE collection_id = $1`, target); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO collection_item_types (collection_id, item_type_id)
		SELECT $1, it.id FROM item_types it
		WHERE it.id = ANY($2::uuid[]) AND (
			NOT EXISTS (SELECT 1 FROM collection_type_item_types j WHERE j.collection_type_id = $3)
			OR it.id IN (SELECT j.item_type_id FROM collection_type_item_types j WHERE j.collection_type_id = $3))`,
		target, head.ItemTypeIDs, ctID); err != nil {
		return nil, err
	}

	if err := s.importCollectionItems(ctx, tx, rep, target, ctID, ctSchema, exp.Items); err != nil {
		return nil, err
	}

	if len(rep.Errors) > 0 || dryRun {
		return rep, nil
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	rep.Applied = true
	return rep, nil
}

// freeCollectionName returns name, or "name (2)", "name (3)"… when another
// collection of the user (not target) already uses it.
func freeCollectionName(ctx context.Context, tx pgx.Tx, userID, target uuid.UUID, name string) (string, error) {
	candidate := name
	for n := 2; ; n++ {
		var taken bool
		if err := tx.QueryRow(ctx,
			`SELECT EXISTS (SELECT 1 FROM collections WHERE user_id = $1 AND name = $2 AND id <> $3)`,
			userID, candidate, target).Scan(&taken); err != nil {
			return "", err
		}
		if !taken {
			return candidate, nil
		}
		if n > 1000 {
			return "", errors.New("no free collection name")
		}
		candidate = fmt.Sprintf("%s (%d)", name, n)
	}
}

// existingLots are the lots of the collection an import updates, by id and by
// item: matching an entry does not go through the whole collection (audit S-034).
type existingLots struct {
	item   map[uuid.UUID]uuid.UUID   // lot → item, for the lots not claimed yet
	byItem map[uuid.UUID][]uuid.UUID // item → its lots, oldest first
	next   map[uuid.UUID]int         // item → first of its lots that may be free
}

func collectLots(rows pgx.Rows) (*existingLots, error) {
	l := &existingLots{item: map[uuid.UUID]uuid.UUID{}, byItem: map[uuid.UUID][]uuid.UUID{}, next: map[uuid.UUID]int{}}
	var id, item uuid.UUID
	_, err := pgx.ForEachRow(rows, []any{&id, &item}, func() error {
		l.item[id] = item
		l.byItem[item] = append(l.byItem[item], id)
		return nil
	})
	return l, err
}

// present tells whether the collection held a lot of the item before the import.
func (l *existingLots) present(item uuid.UUID) bool { return len(l.byItem[item]) > 0 }

// claim returns the lot an entry updates, once: the lot of its id when it is of
// the same item or, for an entry without id, the oldest lot of its item left.
func (l *existingLots) claim(e model.CollectionExportItem) (uuid.UUID, bool) {
	if e.ID != uuid.Nil {
		if item, ok := l.item[e.ID]; !ok || item != e.ItemID {
			return uuid.Nil, false
		}
		delete(l.item, e.ID)
		return e.ID, true
	}
	for ids := l.byItem[e.ItemID]; l.next[e.ItemID] < len(ids); {
		id := ids[l.next[e.ItemID]]
		l.next[e.ItemID]++
		if _, free := l.item[id]; free {
			delete(l.item, id)
			return id, true
		}
	}
	return uuid.Nil, false
}

func (s *PgStore) importCollectionItems(ctx context.Context, tx pgx.Tx, rep *model.ImportReport,
	collectionID, ctID uuid.UUID, schema json.RawMessage, entries []model.CollectionExportItem) error {
	im := &importer{s: s, tx: tx, rep: rep}
	counts := rep.Counts[model.EntityItems]

	ids := make([]uuid.UUID, 0, len(entries))
	for _, e := range entries {
		ids = append(ids, e.ItemID)
	}
	// A duplicate merged since the export: the item that replaced it.
	merged, err := mergedItems(ctx, tx, ids)
	if err != nil {
		return err
	}
	entries = slices.Clone(entries)
	for i := range entries {
		if kept, ok := merged[entries[i].ItemID]; ok {
			entries[i].ItemID, ids[i] = kept, kept
		}
	}
	// Item type of each known item (absent = not in the catalogue).
	itemType := make(map[uuid.UUID]uuid.UUID, len(ids))
	rows, err := tx.Query(ctx, `SELECT id, item_type_id FROM items WHERE id = ANY($1)`, ids)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id, typ uuid.UUID
		if err := rows.Scan(&id, &typ); err != nil {
			return err
		}
		itemType[id] = typ
	}
	if err := rows.Err(); err != nil {
		return err
	}
	// Allowed item types (empty = all) ; items already in the collection are kept as they are.
	allowed, err := uuidColumn(ctx, tx,
		`SELECT item_type_id FROM collection_type_item_types WHERE collection_type_id = $1`, ctID)
	if err != nil {
		return err
	}
	// Those the collection accepts, when it narrows them (P7-1b, already within the type).
	own, err := uuidColumn(ctx, tx,
		`SELECT item_type_id FROM collection_item_types WHERE collection_id = $1`, collectionID)
	if err != nil {
		return err
	}
	if len(own) > 0 {
		allowed = own
	}
	// Lots of the collection, oldest first: an entry of the file updates the lot
	// with its id, or, in files older than P7-1 (no lot id), the oldest lot of its
	// item not matched yet. Other entries create a lot.
	rows, err = tx.Query(ctx,
		`SELECT id, item_id FROM collection_items WHERE collection_id = $1 ORDER BY created_at, id`, collectionID)
	if err != nil {
		return err
	}
	lots, err := collectLots(rows)
	if err != nil {
		return err
	}

	const update = `
		UPDATE collection_items SET attributes = $2, quantity = $3
		WHERE id = $1 AND (attributes, quantity) IS DISTINCT FROM ($2, $3)
		RETURNING false`
	const insert = `
		INSERT INTO collection_items (id, collection_id, item_id, attributes, quantity, created_at)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING true`
	seen := make(map[uuid.UUID]bool, len(entries))
	keep := make([]uuid.UUID, 0, len(entries))
	for i, e := range entries {
		o, ok, err := im.row(ctx, model.EntityItems, i, e.ItemID, func(sp pgx.Tx) (outcome, error) {
			quantity := e.Quantity
			if quantity == 0 {
				quantity = 1
			}
			switch {
			case e.ItemID == uuid.Nil:
				return 0, rowError("item_id is required")
			case e.ID != uuid.Nil && seen[e.ID]:
				return 0, rowError("lot listed twice in the file")
			case itemType[e.ItemID] == uuid.Nil:
				return 0, rowError("unknown item_id (not in the catalogue)")
			case len(allowed) > 0 && !slices.Contains(allowed, itemType[e.ItemID]) && !lots.present(e.ItemID):
				return 0, rowError("item type not allowed by the collection type")
			case quantity < 1 || quantity > model.MaxQuantity:
				return 0, rowError(fmt.Sprintf("quantity must be between 1 and %d", model.MaxQuantity))
			}
			attrs := emptyObject(e.Attributes)
			if err := model.CheckLotAttributes(attrs); err != nil {
				return 0, err
			}
			if err := validateAttrs(schema, attrs); err != nil {
				return 0, err
			}
			if id, ok := lots.claim(e); ok {
				keep = append(keep, id)
				// Same lock and same guard as UpdateCollectionItem: never under the copies on loan (audit S-013).
				if _, err := sp.Exec(ctx, `SELECT 1 FROM collection_items WHERE id = $1 FOR UPDATE`, id); err != nil {
					return 0, err
				}
				lent, err := lentCopies(ctx, sp, id, nil)
				if err != nil {
					return 0, err
				}
				if quantity < lent {
					return 0, rowError(fmt.Sprintf("quantity below the %d copies on loan", lent))
				}
				return upsert(ctx, sp, update, id, attrs, quantity)
			}
			// New lot: the id of the file when it is free.
			id := e.ID
			if id != uuid.Nil {
				var taken bool
				if err := sp.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM collection_items WHERE id = $1)`, id).Scan(&taken); err != nil {
					return 0, err
				}
				if taken {
					id = uuid.Nil
				}
			}
			if id == uuid.Nil {
				id = uuid.New()
			}
			added := e.AddedAt
			if added.IsZero() {
				added = time.Now()
			}
			keep = append(keep, id)
			return upsert(ctx, sp, insert, id, collectionID, e.ItemID, attrs, quantity, added)
		})
		if err != nil {
			return err
		}
		if e.ID != uuid.Nil {
			seen[e.ID] = true
		}
		if ok {
			o.count(counts)
		}
	}

	// A lot on loan is not dropped because the file no longer lists it: its loans would go with it (audit S-013).
	rows, err = tx.Query(ctx, `SELECT ci.id FROM collection_items ci
		WHERE ci.collection_id = $1 AND NOT (ci.id = ANY($2))
			AND EXISTS (SELECT 1 FROM loans l WHERE l.lot_id = ci.id AND l.returned_at IS NULL)
		ORDER BY ci.created_at, ci.id FOR UPDATE OF ci`, collectionID, keep)
	if err != nil {
		return err
	}
	onLoan, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return err
	}
	for _, id := range onLoan {
		rep.Fail(model.EntityItems, -1, &id, "lot on loan missing from the file: end its loans first, or keep the lot")
	}
	keep = append(keep, onLoan...)

	// The collection becomes exactly the file: drop the lots it no longer lists.
	tag, err := tx.Exec(ctx,
		`DELETE FROM collection_items WHERE collection_id = $1 AND NOT (id = ANY($2))`,
		collectionID, keep)
	if err != nil {
		return err
	}
	counts.Removed = int(tag.RowsAffected())
	return nil
}
