package store

import (
	"context"
	"encoding/json"
	"errors"
	"slices"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shinsaber/colec/internal/itemmerge"
	"github.com/shinsaber/colec/internal/model"
)

// Merge of duplicates (version 1.0, lot 7).

// ErrMergeTypes: the two items are not of the same type.
var ErrMergeTypes = errors.New("items of different types")

// MergeItems makes keptID the only record of two: everything that points to
// the duplicate in.ItemID follows, then it is deleted and its address
// remembered (item_merges). One transaction; a dry run does it all and rolls
// back, so its report is exact. check validates the final attributes against
// the schema of the type; its error cancels everything and is returned as is.
//
// Every column that references items is handled here: TestMergeCoversItemReferences
// compares them to MergedReferences.
func (s *PgStore) MergeItems(ctx context.Context, keptID uuid.UUID, in model.ItemMerge, check func(schema, attrs json.RawMessage) error) (*model.ItemMergeReport, error) {
	retiredID := in.ItemID
	tx, err := s.begin(WithOrigin(ctx, OriginMerge, retiredID.String()))
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	m := &itemMerger{tx: tx, kept: keptID, retired: retiredID,
		rep: &model.ItemMergeReport{DryRun: in.DryRun, KeptID: keptID, RetiredID: retiredID}}
	if err := m.attributes(ctx, in.Attributes, check); err != nil {
		return nil, err
	}
	for _, step := range []func(context.Context) error{
		m.relations, m.members, m.reviews, m.proposals, m.retire,
	} {
		if err := step(ctx); err != nil {
			return nil, err
		}
	}
	if in.DryRun {
		return m.rep, nil // deferred rollback
	}
	return m.rep, tx.Commit(ctx)
}

// MergedReferences are the columns that reference items and follow a merge.
var MergedReferences = []string{
	"collection_items.item_id", "gift_reservations.item_id", "item_articles.item_id", "item_merges.kept_id",
	"item_relations.source_item_id", "item_relations.target_item_id", "item_tags.item_id", "proposals.item_id",
	"recommendations.item_id", "reviews.context_item_id", "reviews.item_id",
}

type itemMerger struct {
	tx            pgx.Tx
	kept, retired uuid.UUID
	rep           *model.ItemMergeReport
}

// exec runs sql with the kept item as $1 and the retired one as $2.
func (m *itemMerger) exec(ctx context.Context, sql string) (int, error) {
	ct, err := m.tx.Exec(ctx, sql, m.kept, m.retired)
	return int(ct.RowsAffected()), err
}

// attributes locks both items, in the order of their ids, and writes the attributes of the kept one.
func (m *itemMerger) attributes(ctx context.Context, chosen json.RawMessage, check func(schema, attrs json.RawMessage) error) error {
	type locked struct {
		id, typ       uuid.UUID
		attrs, schema json.RawMessage
	}
	rows, err := m.tx.Query(ctx, `
		SELECT i.id, i.item_type_id, i.attributes, t.attributes_schema
		FROM items i JOIN item_types t ON t.id = i.item_type_id
		WHERE i.id IN ($1, $2) ORDER BY i.id FOR UPDATE OF i`, m.kept, m.retired)
	if err != nil {
		return err
	}
	items, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (locked, error) {
		var l locked
		err := row.Scan(&l.id, &l.typ, &l.attrs, &l.schema)
		return l, err
	})
	if err != nil {
		return err
	}
	if len(items) != 2 {
		return ErrNotFound
	}
	if items[0].typ != items[1].typ {
		return ErrMergeTypes
	}
	kept, retired := items[0], items[1]
	if kept.id != m.kept {
		kept, retired = retired, kept
	}
	merged, conflicts, err := itemmerge.Attributes(kept.schema, kept.attrs, retired.attrs)
	if err != nil {
		return err
	}
	if len(chosen) > 0 {
		merged = chosen
	}
	if err := check(kept.schema, merged); err != nil {
		return err
	}
	m.rep.Attributes, m.rep.Conflicts = merged, conflicts
	_, err = m.tx.Exec(ctx, `UPDATE items SET attributes = $2 WHERE id = $1 AND attributes IS DISTINCT FROM $2`, m.kept, merged)
	return err
}

// relations moves the relations of the retired item. One the kept item already
// has (same type, same other end) completes it and goes; one between the two
// items goes too.
func (m *itemMerger) relations(ctx context.Context) (err error) {
	if m.rep.RelationsRemoved, err = m.exec(ctx, `
		DELETE FROM item_relations WHERE source_item_id IN ($1, $2) AND target_item_id IN ($1, $2)
			AND source_item_id <> target_item_id`); err != nil {
		return err
	}
	if _, err = m.exec(ctx, `
		UPDATE item_relations k SET attributes = r.attributes || k.attributes
		FROM item_relations r
		WHERE k.relation_type_id = r.relation_type_id AND k.id <> r.id
			AND ((k.source_item_id = $1 AND r.source_item_id = $2 AND k.target_item_id = r.target_item_id)
			  OR (k.target_item_id = $1 AND r.target_item_id = $2 AND k.source_item_id = r.source_item_id))
			AND k.attributes IS DISTINCT FROM r.attributes || k.attributes`); err != nil {
		return err
	}
	if m.rep.RelationsMerged, err = m.exec(ctx, `
		DELETE FROM item_relations r USING item_relations k
		WHERE k.relation_type_id = r.relation_type_id AND k.id <> r.id
			AND ((k.source_item_id = $1 AND r.source_item_id = $2 AND k.target_item_id = r.target_item_id)
			  OR (k.target_item_id = $1 AND r.target_item_id = $2 AND k.source_item_id = r.source_item_id))`); err != nil {
		return err
	}
	m.rep.RelationsMoved, err = m.exec(ctx, `
		UPDATE item_relations SET
			source_item_id = CASE WHEN source_item_id = $2 THEN $1 ELSE source_item_id END,
			target_item_id = CASE WHEN target_item_id = $2 THEN $1 ELSE target_item_id END
		WHERE source_item_id = $2 OR target_item_id = $2`)
	return err
}

// members moves what members attached to the retired item, reviews apart. Lots
// are not joined: two copies may be in different states, their owner decides.
// The gifts reserved are not reported: the admin may be the one they are for.
func (m *itemMerger) members(ctx context.Context) (err error) {
	if m.rep.Lots, err = m.exec(ctx, `UPDATE collection_items SET item_id = $1 WHERE item_id = $2`); err != nil {
		return err
	}
	if m.rep.Articles, err = m.exec(ctx, `UPDATE item_articles SET item_id = $1 WHERE item_id = $2`); err != nil {
		return err
	}
	for _, sql := range []string{
		`UPDATE gift_reservations SET item_id = $1 WHERE item_id = $2`,
		`INSERT INTO item_tags (item_id, tag_id) SELECT $1::uuid, tag_id FROM item_tags WHERE item_id = $2 ON CONFLICT DO NOTHING`,
		`DELETE FROM item_tags WHERE item_id = $2 AND $1::uuid IS NOT NULL`,
		// Already recommended by the same member to the same one.
		`DELETE FROM recommendations r USING recommendations k WHERE r.item_id = $2 AND k.item_id = $1
			AND k.sender_id = r.sender_id AND k.recipient_id = r.recipient_id`,
	} {
		if _, err := m.exec(ctx, sql); err != nil {
			return err
		}
	}
	m.rep.Recommendations, err = m.exec(ctx, `UPDATE recommendations SET item_id = $1 WHERE item_id = $2`)
	return err
}

// reviews moves the reviews. A member has one per item: of two, the one
// changed last stays (decision of 2026-12-23), the other goes with its comments.
func (m *itemMerger) reviews(ctx context.Context) error {
	rows, err := m.tx.Query(ctx, `
		DELETE FROM reviews r USING reviews o
		WHERE r.user_id = o.user_id AND NOT r.anonymized AND NOT o.anonymized
			AND ((r.item_id = $2 AND o.item_id = $1 AND r.updated_at <= o.updated_at)
			  OR (r.item_id = $1 AND o.item_id = $2 AND r.updated_at < o.updated_at))
		RETURNING r.user_id`, m.kept, m.retired)
	if err != nil {
		return err
	}
	if m.rep.ReviewAuthors, err = pgx.CollectRows(rows, pgx.RowTo[uuid.UUID]); err != nil {
		return err
	}
	m.rep.ReviewsRemoved = len(m.rep.ReviewAuthors)
	if m.rep.ReviewsMoved, err = m.exec(ctx, `UPDATE reviews SET item_id = $1 WHERE item_id = $2`); err != nil {
		return err
	}
	// The edition a review names; an item is not an edition of itself.
	_, err = m.exec(ctx, `UPDATE reviews SET context_item_id = NULLIF($1, item_id) WHERE context_item_id = $2`)
	return err
}

// proposals points the reports and the proposals not decided yet to the kept item.
func (m *itemMerger) proposals(ctx context.Context) error {
	reports, err := m.exec(ctx, `UPDATE proposals SET item_id = $1 WHERE item_id = $2`)
	if err != nil {
		return err
	}
	rows, err := m.tx.Query(ctx, `SELECT id, payload, base FROM proposals
		WHERE status = ANY($1) AND payload::text LIKE '%' || $2::text || '%' ORDER BY id FOR UPDATE`,
		[]string{model.ProposalDraft, model.ProposalPending, model.ProposalChangesRequested}, m.retired.String())
	if err != nil {
		return err
	}
	type open struct {
		id      uuid.UUID
		payload *model.CatalogExport
		base    *model.ProposalBase
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (open, error) {
		var o open
		err := row.Scan(&o.id, &o.payload, &o.base)
		return o, err
	})
	if err != nil {
		return err
	}
	for _, o := range list {
		if err := m.retarget(ctx, o.payload, o.base); err != nil {
			return err
		}
		if _, err := m.tx.Exec(ctx, `UPDATE proposals SET payload = $2, base = $3 WHERE id = $1`, o.id, o.payload, o.base); err != nil {
			return err
		}
	}
	m.rep.Proposals = reports + len(list)
	return nil
}

// retarget makes a proposal speak of the kept item: a change proposed to the
// retired one becomes a change of it, compared to the same snapshot, unless the
// proposal already changes the kept item. base is nil before submission.
func (m *itemMerger) retarget(ctx context.Context, p *model.CatalogExport, base *model.ProposalBase) error {
	both := slices.ContainsFunc(p.Items, func(i model.ExportItem) bool { return i.ID == m.kept })
	if both {
		p.Items = slices.DeleteFunc(p.Items, func(i model.ExportItem) bool { return i.ID == m.retired })
	}
	for i := range p.Items {
		if p.Items[i].ID == m.retired {
			p.Items[i].ID = m.kept
		}
	}
	touched := map[uuid.UUID]bool{}
	for _, rel := range p.Relations {
		touched[rel.ID] = rel.SourceItemID == m.retired || rel.TargetItemID == m.retired
	}
	list := retargetRelations(p.Relations, map[uuid.UUID]uuid.UUID{m.retired: m.kept})
	p.Relations = make([]model.ExportRelation, 0, len(list))
	seen := map[uuid.UUID]bool{}
	for _, rel := range list {
		if touched[rel.ID] {
			// The kept item may already have this relation: the proposal then changes that one.
			known, err := equivalentRelation(ctx, m.tx, rel)
			if err != nil {
				return err
			}
			if known != uuid.Nil {
				if base != nil {
					if snapshot, ok := base.Relations[rel.ID]; ok {
						base.Relations[known] = snapshot
						delete(base.Relations, rel.ID)
					}
				}
				rel.ID = known
			}
		}
		if !seen[rel.ID] {
			p.Relations = append(p.Relations, rel)
			seen[rel.ID] = true
		}
	}
	if base == nil {
		return nil
	}
	if attrs, ok := base.Items[m.retired]; ok {
		if !both {
			base.Items[m.kept] = attrs
		}
		delete(base.Items, m.retired)
	}
	if tags, ok := base.Tags[m.retired]; ok {
		if !both {
			base.Tags[m.kept] = tags
		}
		delete(base.Tags, m.retired)
	}
	return nil
}

// equivalentRelation returns the relation of the catalogue with the type and
// the ends of rel under another id, uuid.Nil if there is none.
func equivalentRelation(ctx context.Context, tx pgx.Tx, rel model.ExportRelation) (id uuid.UUID, err error) {
	err = tx.QueryRow(ctx, `SELECT id FROM item_relations
		WHERE relation_type_id = $1 AND source_item_id = $2 AND target_item_id = $3 AND id <> $4`,
		rel.RelationTypeID, rel.SourceItemID, rel.TargetItemID, rel.ID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, nil
	}
	return id, err
}

// retargetRelations replaces the merged items (retired → kept) at both ends of
// relations, and drops those that would link an item to itself.
func retargetRelations(list []model.ExportRelation, merged map[uuid.UUID]uuid.UUID) []model.ExportRelation {
	out := make([]model.ExportRelation, 0, len(list))
	for _, rel := range list {
		src, srcMerged := merged[rel.SourceItemID]
		if srcMerged {
			rel.SourceItemID = src
		}
		dst, dstMerged := merged[rel.TargetItemID]
		if dstMerged {
			rel.TargetItemID = dst
		}
		if (srcMerged || dstMerged) && rel.SourceItemID == rel.TargetItemID {
			continue
		}
		out = append(out, rel)
	}
	return out
}

// retire deletes the duplicate and remembers its address, and those already merged into it.
func (m *itemMerger) retire(ctx context.Context) error {
	if _, err := m.exec(ctx, `UPDATE item_merges SET kept_id = $1 WHERE kept_id = $2`); err != nil {
		return err
	}
	if _, err := m.exec(ctx, `INSERT INTO item_merges (retired_id, kept_id) VALUES ($2, $1)`); err != nil {
		return err
	}
	_, err := m.exec(ctx, `WITH ref AS (SELECT set_config('colec.origin_ref', $1::uuid::text, true))
		DELETE FROM items USING ref WHERE id = $2`)
	return err
}

// MergedInto returns the item that replaced a merged one, ErrNotFound for any other id.
func (s *PgStore) MergedInto(ctx context.Context, id uuid.UUID) (uuid.UUID, error) {
	var kept uuid.UUID
	err := s.pool.QueryRow(ctx, `SELECT kept_id FROM item_merges WHERE retired_id = $1`, id).Scan(&kept)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrNotFound
	}
	return kept, err
}

// mergedItems returns, among ids, those merged into another item (retired → kept).
func mergedItems(ctx context.Context, tx pgx.Tx, ids []uuid.UUID) (map[uuid.UUID]uuid.UUID, error) {
	out := map[uuid.UUID]uuid.UUID{}
	rows, err := tx.Query(ctx, `SELECT retired_id, kept_id FROM item_merges WHERE retired_id = ANY($1)`, ids)
	if err != nil {
		return nil, err
	}
	var retired, kept uuid.UUID
	_, err = pgx.ForEachRow(rows, []any{&retired, &kept}, func() error {
		out[retired] = kept
		return nil
	})
	return out, err
}

// mergedRelation points a relation of a file to the items that replaced its
// ends. known: nothing to write, it would link an item to itself or the merge
// already joined it to an equivalent one.
func mergedRelation(ctx context.Context, tx pgx.Tx, rel model.ExportRelation, merged map[uuid.UUID]uuid.UUID) (moved model.ExportRelation, known bool, err error) {
	list := retargetRelations([]model.ExportRelation{rel}, merged)
	if len(list) == 0 {
		return rel, true, nil
	}
	moved = list[0]
	if moved.SourceItemID == rel.SourceItemID && moved.TargetItemID == rel.TargetItemID {
		return moved, false, nil
	}
	other, err := equivalentRelation(ctx, tx, moved)
	return moved, other != uuid.Nil, err
}
