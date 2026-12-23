package store

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
)

// Batch actions on a collection (version 1.0, lot 5): several items or lots at
// once, each in one transaction, all or nothing.

var (
	// ErrItemTypeNotAllowed: an item of a type the collection does not accept.
	ErrItemTypeNotAllowed = errors.New("item type not allowed")
	// ErrLotLent: a lot with a loan in progress, that this action would lose.
	ErrLotLent = errors.New("lot lent")
)

// LotDestination is the collection that receives moved lots.
type LotDestination struct {
	CollectionID uuid.UUID
	// Accepted item types (empty: all).
	Accepted []uuid.UUID
	// Attributes replacing those of the lots; nil: each lot keeps its own.
	Attributes json.RawMessage
	// Lendable: the lots keep their loans; otherwise a lent lot is refused.
	Lendable bool
	// Reservable: the lots keep their gift reservations; otherwise they leave the list, as when removed.
	Reservable bool
}

// checkItemTypes refuses unknown items (ErrNotFound) and, when accepted is
// not empty, items of another type (ErrItemTypeNotAllowed). ids are distinct.
func checkItemTypes(ctx context.Context, tx pgx.Tx, ids, accepted []uuid.UUID) error {
	var found, allowed int
	if err := tx.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE item_type_id = ANY($2))
		FROM items WHERE id = ANY($1)`, ids, accepted).Scan(&found, &allowed); err != nil {
		return err
	}
	switch {
	case found != len(ids):
		return ErrNotFound
	case len(accepted) > 0 && allowed != found:
		return ErrItemTypeNotAllowed
	}
	return nil
}

// lockLots locks lots of a collection in id order (two actions cannot
// deadlock); one missing is ErrNotFound. ids are distinct.
func lockLots(ctx context.Context, tx pgx.Tx, collectionID uuid.UUID, ids []uuid.UUID) ([]*model.CollectionItem, error) {
	rows, err := tx.Query(ctx, `SELECT `+lotColumns+` FROM collection_items
		WHERE collection_id = $1 AND id = ANY($2) ORDER BY id FOR UPDATE`, collectionID, ids)
	if err != nil {
		return nil, err
	}
	lots, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (*model.CollectionItem, error) { return scanLot(row) })
	if err != nil {
		return nil, err
	}
	if len(lots) != len(ids) {
		return nil, ErrNotFound
	}
	return lots, nil
}

// refuseLent answers ErrLotLent when one of the lots, already locked, has a loan in progress.
func refuseLent(ctx context.Context, tx pgx.Tx, ids []uuid.UUID) error {
	var lent bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM loans WHERE lot_id = ANY($1) AND returned_at IS NULL)`,
		ids).Scan(&lent); err != nil {
		return err
	}
	if lent {
		return ErrLotLent
	}
	return nil
}

// AddCollectionItems creates one lot per item, even for an item already in
// the collection. Sorted by date, the latest first, the lots follow the order
// of the list: each is a microsecond older than the one before.
func (s *PgStore) AddCollectionItems(ctx context.Context, collectionID uuid.UUID, in model.CollectionItemsAdd, accepted []uuid.UUID) (int, error) {
	attrs := in.Attributes
	if len(attrs) == 0 {
		attrs = json.RawMessage(`{}`)
	}
	quantity := 1
	if in.Quantity != nil {
		quantity = *in.Quantity
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := checkItemTypes(ctx, tx, in.ItemIDs, accepted); err != nil {
		return 0, err
	}
	ct, err := tx.Exec(ctx, `INSERT INTO collection_items (collection_id, item_id, attributes, quantity, created_at)
		SELECT $1, i.id, $3, $4, now() - (i.rank - 1) * interval '1 microsecond'
		FROM unnest($2::uuid[]) WITH ORDINALITY AS i(id, rank)`, collectionID, in.ItemIDs, attrs, quantity)
	if isForeignKeyViolation(err) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, err
	}
	return int(ct.RowsAffected()), tx.Commit(ctx)
}

// UpdateCollectionLots writes the properties of in.Attributes in every lot,
// the others unchanged. check validates the result of each lot; its error
// cancels everything and is returned as is.
func (s *PgStore) UpdateCollectionLots(ctx context.Context, collectionID uuid.UUID, in model.CollectionLotsUpdate, check func(attrs json.RawMessage) error) (int, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := lockLots(ctx, tx, collectionID, in.LotIDs); err != nil {
		return 0, err
	}
	rows, err := tx.Query(ctx, `UPDATE collection_items SET attributes = attributes || $2::jsonb
		WHERE id = ANY($1) RETURNING attributes`, in.LotIDs, in.Attributes)
	if err != nil {
		return 0, err
	}
	written, err := pgx.CollectRows(rows, pgx.RowTo[json.RawMessage])
	if err != nil {
		return 0, err
	}
	for _, attrs := range written {
		if err := check(attrs); err != nil {
			return 0, err
		}
	}
	return len(written), tx.Commit(ctx)
}

// MoveCollectionLots moves lots, with their quantity and the date they were added, to another collection.
func (s *PgStore) MoveCollectionLots(ctx context.Context, collectionID uuid.UUID, lotIDs []uuid.UUID, to LotDestination) (int, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	lots, err := lockLots(ctx, tx, collectionID, lotIDs)
	if err != nil {
		return 0, err
	}
	if !to.Lendable {
		if err := refuseLent(ctx, tx, lotIDs); err != nil {
			return 0, err
		}
	}
	// Distinct: an item may form several of the lots.
	seen := make(map[uuid.UUID]bool, len(lots))
	items := make([]uuid.UUID, 0, len(lots))
	for _, lot := range lots {
		if !seen[lot.ItemID] {
			seen[lot.ItemID] = true
			items = append(items, lot.ItemID)
		}
	}
	if err := checkItemTypes(ctx, tx, items, to.Accepted); err != nil {
		return 0, err
	}
	if !to.Reservable {
		// As when a lot is removed: a gift handed over is received (trigger gift_lot_deleted), any other
		// reservation loses its lot and RunReminders tells its giver. The owner learns nothing.
		if _, err := tx.Exec(ctx, `UPDATE gift_reservations SET lot_id = NULL, updated_at = now(),
				status = CASE WHEN status = 'given' THEN 'received' ELSE status END,
				received_at = CASE WHEN status = 'given' THEN now() ELSE received_at END
			WHERE lot_id = ANY($1)`, lotIDs); err != nil {
			return 0, err
		}
	}
	ct, err := tx.Exec(ctx, `UPDATE collection_items SET collection_id = $2, attributes = COALESCE($3::jsonb, attributes)
		WHERE id = ANY($1)`, lotIDs, to.CollectionID, to.Attributes)
	if isForeignKeyViolation(err) {
		return 0, ErrNotFound
	}
	if err != nil {
		return 0, err
	}
	return int(ct.RowsAffected()), tx.Commit(ctx)
}

// RemoveCollectionLots removes lots, unless one of them is lent (ErrLotLent).
func (s *PgStore) RemoveCollectionLots(ctx context.Context, collectionID uuid.UUID, lotIDs []uuid.UUID) (int, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := lockLots(ctx, tx, collectionID, lotIDs); err != nil {
		return 0, err
	}
	if err := refuseLent(ctx, tx, lotIDs); err != nil {
		return 0, err
	}
	ct, err := tx.Exec(ctx, `DELETE FROM collection_items WHERE id = ANY($1)`, lotIDs)
	if err != nil {
		return 0, err
	}
	return int(ct.RowsAffected()), tx.Commit(ctx)
}

// ListItemsCollections lists, for each of the items present in a collection of the user, its lots there.
func (s *PgStore) ListItemsCollections(ctx context.Context, userID uuid.UUID, itemIDs []uuid.UUID) ([]model.RelatedItemCollections, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT ci.item_id, c.id, c.name, c.collection_type_id, ci.id, ci.quantity, ci.attributes
		FROM collection_items ci
		JOIN collections c ON c.id = ci.collection_id AND c.user_id = $2
		WHERE ci.item_id = ANY($1)
		ORDER BY ci.item_id, c.name, ci.created_at, ci.id`, itemIDs, userID)
	if err != nil {
		return nil, err
	}
	return collectMemberships(rows)
}
