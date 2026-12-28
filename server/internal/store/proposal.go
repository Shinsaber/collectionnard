package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shinsaber/colec/internal/label"
	"github.com/shinsaber/colec/internal/model"
)

// Proposals (P4-3b). Status changes are guarded in SQL (`WHERE status = ANY`):
// a concurrent change makes the second one fail with ErrConflict.

const proposalColumns = `p.id, p.kind, p.status, p.title, p.description, p.payload, p.base, p.item_id,
	p.author_id, a.username, a.display_name, a.avatar, a.disabled_at IS NOT NULL,
	p.reviewer_id, r.username, r.display_name, r.avatar, p.review_comment,
	(SELECT count(*) FROM proposal_comments c WHERE c.proposal_id = p.id),
	p.created_at, p.updated_at, p.submitted_at, p.decided_at`

const proposalFrom = ` FROM proposals p JOIN users a ON a.id = p.author_id LEFT JOIN users r ON r.id = p.reviewer_id`

// ErrProposalStale: an entity a proposal changes was modified after its conflicts were looked for.
var ErrProposalStale = errors.New("entities changed since they were compared")

func scanProposal(row pgx.Row) (*model.Proposal, error) {
	var p model.Proposal
	var payload, base []byte
	var rName *string
	var rDisplay, rAvatar *string
	if err := row.Scan(&p.ID, &p.Kind, &p.Status, &p.Title, &p.Description, &payload, &base, &p.ItemID,
		&p.AuthorID, &p.Author.Username, &p.Author.DisplayName, &p.Author.Avatar, &p.AuthorDisabled,
		&p.ReviewerID, &rName, &rDisplay, &rAvatar, &p.ReviewComment, &p.CommentCount,
		&p.CreatedAt, &p.UpdatedAt, &p.SubmittedAt, &p.DecidedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if len(payload) > 0 {
		p.Payload = &model.CatalogExport{}
		if err := json.Unmarshal(payload, p.Payload); err != nil {
			return nil, fmt.Errorf("proposal %s payload: %w", p.ID, err)
		}
	}
	if len(base) > 0 {
		p.Base = &model.ProposalBase{}
		if err := json.Unmarshal(base, p.Base); err != nil {
			return nil, fmt.Errorf("proposal %s base: %w", p.ID, err)
		}
	}
	if rName != nil {
		p.Reviewer = &model.Owner{Username: *rName, DisplayName: rDisplay, Avatar: rAvatar}
	}
	return &p, nil
}

func jsonOrNil(v any) ([]byte, error) {
	if v == nil {
		return nil, nil
	}
	return json.Marshal(v)
}

func (s *PgStore) CreateProposal(ctx context.Context, authorID uuid.UUID, in model.ProposalInput) (*model.Proposal, error) {
	var payload []byte
	if in.Payload != nil {
		var err error
		if payload, err = json.Marshal(in.Payload); err != nil {
			return nil, err
		}
	}
	var id uuid.UUID
	err := s.pool.QueryRow(ctx,
		`INSERT INTO proposals (author_id, kind, title, description, payload, item_id)
		 VALUES ($1, $2, $3, NULLIF($4, ''), $5, $6) RETURNING id`,
		authorID, in.Kind, in.Title, in.Description, payload, in.ItemID).Scan(&id)
	if err != nil {
		if isForeignKeyViolation(err) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return s.GetProposal(ctx, id)
}

func (s *PgStore) GetProposal(ctx context.Context, id uuid.UUID) (*model.Proposal, error) {
	return scanProposal(s.pool.QueryRow(ctx, `SELECT `+proposalColumns+proposalFrom+` WHERE p.id = $1`, id))
}

func (s *PgStore) ListProposals(ctx context.Context, f model.ProposalFilter, pg model.Pagination) ([]model.Proposal, int, error) {
	where := "TRUE"
	args := []any{}
	add := func(cond string, v any) {
		args = append(args, v)
		where += fmt.Sprintf(" AND "+cond, len(args))
	}
	if f.AuthorID != nil {
		add("p.author_id = $%d", *f.AuthorID)
	}
	if f.ExcludeAuthor != nil {
		add("p.author_id <> $%d", *f.ExcludeAuthor)
	}
	if f.Review {
		where += " AND p.status <> 'draft'"
	}
	if f.Status != "" {
		add("p.status = $%d", f.Status)
	}
	order := "p.created_at DESC"
	if f.Review { // pending first, oldest first; then the decided ones, newest first
		order = "(p.status = 'pending') DESC, CASE WHEN p.status = 'pending' THEN p.submitted_at END ASC, p.updated_at DESC"
	}
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM proposals p WHERE `+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	args = append(args, pg.PerPage, pg.Offset())
	rows, err := s.pool.Query(ctx, fmt.Sprintf(`SELECT %s%s WHERE %s ORDER BY %s, p.id LIMIT $%d OFFSET $%d`,
		proposalColumns, proposalFrom, where, order, len(args)-1, len(args)), args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	out := []model.Proposal{}
	for rows.Next() {
		p, err := scanProposal(rows)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, *p)
	}
	return out, total, rows.Err()
}

// UpdateProposal changes the content of a draft or of a proposal sent back
// for changes (ErrConflict otherwise).
func (s *PgStore) UpdateProposal(ctx context.Context, id uuid.UUID, in model.ProposalInput) (*model.Proposal, error) {
	payload, err := jsonOrNil(in.Payload)
	if err != nil {
		return nil, err
	}
	if in.Payload == nil {
		payload = nil
	}
	tag, err := s.pool.Exec(ctx,
		`UPDATE proposals SET title = $2, description = NULLIF($3, ''), payload = $4, item_id = $5, updated_at = now()
		 WHERE id = $1 AND status IN ('draft', 'changes_requested')`,
		id, in.Title, in.Description, payload, in.ItemID)
	if err != nil {
		if isForeignKeyViolation(err) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		return nil, ErrConflict
	}
	return s.GetProposal(ctx, id)
}

// SubmitProposal moves a draft or a proposal sent back to pending, with the
// snapshot of the existing entities it changes; what a merge recorded in the
// former one is kept (ProposalBase.KeepMerged).
func (s *PgStore) SubmitProposal(ctx context.Context, id uuid.UUID, base *model.ProposalBase) (*model.Proposal, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var status string
	var former *model.ProposalBase
	err = tx.QueryRow(ctx, `SELECT status, base FROM proposals WHERE id = $1 FOR UPDATE`, id).Scan(&status, &former)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if status != model.ProposalDraft && status != model.ProposalChangesRequested {
		return nil, ErrConflict
	}
	if base != nil {
		base.KeepMerged(former)
	}
	if _, err := tx.Exec(ctx, `UPDATE proposals SET status = 'pending', base = $2, submitted_at = now(), decided_at = NULL,
		updated_at = now() WHERE id = $1`, id, base); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return s.GetProposal(ctx, id)
}

// WithdrawProposal: the author takes back a proposal not yet decided.
func (s *PgStore) WithdrawProposal(ctx context.Context, id uuid.UUID) (*model.Proposal, error) {
	return s.moveProposal(ctx, id, []string{model.ProposalDraft, model.ProposalPending, model.ProposalChangesRequested},
		`status = 'withdrawn', decided_at = now()`)
}

// ReviewProposal records a moderator decision on a pending proposal without
// touching the catalog: rejected, changes_requested, or accepted (field
// suggestion, report).
func (s *PgStore) ReviewProposal(ctx context.Context, id uuid.UUID, status string, reviewerID uuid.UUID, comment string) (*model.Proposal, error) {
	decided := "decided_at = now()"
	if status == model.ProposalChangesRequested {
		decided = "decided_at = NULL"
	}
	return s.moveProposal(ctx, id, []string{model.ProposalPending},
		`status = $3, reviewer_id = $4, review_comment = NULLIF($5, ''), `+decided, status, reviewerID, comment)
}

func (s *PgStore) moveProposal(ctx context.Context, id uuid.UUID, from []string, set string, args ...any) (*model.Proposal, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE proposals SET `+set+`, updated_at = now()
		WHERE id = $1 AND status = ANY($2)`, append([]any{id, from}, args...)...)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		if _, err := s.GetProposal(ctx, id); err != nil {
			return nil, err
		}
		return nil, ErrConflict
	}
	return s.GetProposal(ctx, id)
}

// AcceptCatalogProposal applies payload through the import, in one
// transaction with the status change: both or neither. ctx carries the
// author of the proposal as actor (origin `proposal`). seen is the snapshot of
// the entities of payload the conflicts were looked for in: if one changed since,
// nothing is written (ErrProposalStale, audit Q-049). The report lists the import
// errors (nothing applied then).
func (s *PgStore) AcceptCatalogProposal(ctx context.Context, id, reviewerID uuid.UUID, payload *model.CatalogExport, seen *model.ProposalBase, comment string) (*model.ImportReport, error) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	unchanged := func(tx pgx.Tx) error {
		items, rels := payload.EntityIDs()
		now, err := entitySnapshot(ctx, tx, items, rels, " ORDER BY id FOR NO KEY UPDATE")
		if err != nil || reflect.DeepEqual(now, seen) {
			return err
		}
		var status string
		if err := tx.QueryRow(ctx, `SELECT status FROM proposals WHERE id = $1`, id).Scan(&status); err != nil {
			return err
		}
		if status != model.ProposalPending {
			return ErrConflict // accepted by someone else: that is what changed them
		}
		return ErrProposalStale
	}
	return s.importCatalog(ctx, payload, false, unchanged, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `UPDATE proposals SET status = 'accepted', reviewer_id = $2, review_comment = NULLIF($3, ''),
			payload = $4, decided_at = now(), updated_at = now() WHERE id = $1 AND status = 'pending'`,
			id, reviewerID, comment, raw)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrConflict
		}
		return nil
	})
}

// openProposal is the content of a proposal not decided yet, which a change of
// the catalogue may have to follow (merge of items, removal of a property).
type openProposal struct {
	id      uuid.UUID
	payload *model.CatalogExport
	base    *model.ProposalBase // nil before the submission
}

// openProposals locks the proposals not decided yet whose content holds text ("": all of them).
func openProposals(ctx context.Context, tx pgx.Tx, text string) ([]openProposal, error) {
	rows, err := tx.Query(ctx, `SELECT id, payload, base FROM proposals
		WHERE status = ANY($1) AND payload::text LIKE '%' || $2::text || '%' ORDER BY id FOR UPDATE`,
		[]string{model.ProposalDraft, model.ProposalPending, model.ProposalChangesRequested}, text)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (openProposal, error) {
		var p openProposal
		err := row.Scan(&p.id, &p.payload, &p.base)
		return p, err
	})
}

func (p openProposal) save(ctx context.Context, tx pgx.Tx) error {
	_, err := tx.Exec(ctx, `UPDATE proposals SET payload = $2, base = $3 WHERE id = $1`, p.id, p.payload, p.base)
	return err
}

// ProposalQuotaUsage counts what limits a member: proposals waiting (pending
// or sent back), accepted ones (they raise the quota), created in 24 h.
func (s *PgStore) ProposalQuotaUsage(ctx context.Context, authorID uuid.UUID) (waiting, accepted, today int, err error) {
	err = s.pool.QueryRow(ctx, `SELECT
		count(*) FILTER (WHERE status IN ('pending', 'changes_requested')),
		count(*) FILTER (WHERE status = 'accepted'),
		count(*) FILTER (WHERE created_at > now() - interval '24 hours')
		FROM proposals WHERE author_id = $1`, authorID).Scan(&waiting, &accepted, &today)
	return
}

// CountProposalsToReview counts the pending proposals of others (badge).
func (s *PgStore) CountProposalsToReview(ctx context.Context, reviewerID uuid.UUID) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx,
		`SELECT count(*) FROM proposals WHERE status = 'pending' AND author_id <> $1`, reviewerID).Scan(&n)
	return n, err
}

// EntitySnapshot returns the current attributes of the given items and
// relations, and the tags of the items, that exist (absent ids: created by the proposal, or deleted).
func (s *PgStore) EntitySnapshot(ctx context.Context, itemIDs, relationIDs []uuid.UUID) (*model.ProposalBase, error) {
	return entitySnapshot(ctx, s.pool, itemIDs, relationIDs, "")
}

// entitySnapshot appends lock to the reading of the items, then of the relations: in this order, as a merge does.
func entitySnapshot(ctx context.Context, q querier, itemIDs, relationIDs []uuid.UUID, lock string) (*model.ProposalBase, error) {
	out := &model.ProposalBase{Items: map[uuid.UUID]json.RawMessage{}, Relations: map[uuid.UUID]json.RawMessage{}, Tags: map[uuid.UUID][]string{}}
	for _, from := range []struct {
		sql string
		ids []uuid.UUID
		dst map[uuid.UUID]json.RawMessage
	}{
		{`SELECT id, attributes FROM items WHERE id = ANY($1)`, itemIDs, out.Items},
		{`SELECT id, attributes FROM item_relations WHERE id = ANY($1)`, relationIDs, out.Relations},
	} {
		if len(from.ids) == 0 {
			continue
		}
		rows, err := q.Query(ctx, from.sql+lock, from.ids)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var id uuid.UUID
			var attrs json.RawMessage
			if err := rows.Scan(&id, &attrs); err != nil {
				rows.Close()
				return nil, err
			}
			from.dst[id] = attrs
		}
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}
	tags, err := itemsTags(ctx, q, itemIDs)
	if err != nil {
		return nil, err
	}
	for id := range out.Items {
		names := make([]string, 0, len(tags[id]))
		for _, t := range tags[id] {
			names = append(names, t.Name)
		}
		out.Tags[id] = model.CleanTags(names)
	}
	return out, nil
}

// ItemRefs names the given items that exist, in the language lang.
func (s *PgStore) ItemRefs(ctx context.Context, ids []uuid.UUID, lang string) ([]model.ProposalItemRef, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT i.id, i.item_type_id, i.attributes, it.attributes_schema
		FROM items i JOIN item_types it ON it.id = i.item_type_id WHERE i.id = ANY($1) ORDER BY i.id`, ids)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (model.ProposalItemRef, error) {
		var ref model.ProposalItemRef
		var attrs, schema json.RawMessage
		err := row.Scan(&ref.ID, &ref.ItemTypeID, &attrs, &schema)
		ref.Label = label.Render(schema, attrs, lang)
		return ref, err
	})
}

// --- Discussion ---

const proposalCommentColumns = `c.id, c.proposal_id, c.author_id, u.username, u.display_name, u.avatar, c.body, c.created_at`

func scanProposalComment(row pgx.CollectableRow) (model.ProposalComment, error) {
	var c model.ProposalComment
	err := row.Scan(&c.ID, &c.ProposalID, &c.AuthorID, &c.Author.Username, &c.Author.DisplayName, &c.Author.Avatar,
		&c.Body, &c.CreatedAt)
	return c, err
}

// ListProposalComments returns one page of the discussion, oldest first, and its length.
func (s *PgStore) ListProposalComments(ctx context.Context, proposalID uuid.UUID, pg model.Pagination) ([]model.ProposalComment, int, error) {
	var total int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM proposal_comments WHERE proposal_id = $1`, proposalID).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.pool.Query(ctx, `SELECT `+proposalCommentColumns+`
		FROM proposal_comments c JOIN users u ON u.id = c.author_id
		WHERE c.proposal_id = $1 ORDER BY c.created_at, c.id LIMIT $2 OFFSET $3`, proposalID, pg.PerPage, pg.Offset())
	if err != nil {
		return nil, 0, err
	}
	out, err := pgx.CollectRows(rows, scanProposalComment)
	return out, total, err
}

// ProposalCommenters returns everyone who wrote in the discussion, once each.
func (s *PgStore) ProposalCommenters(ctx context.Context, proposalID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT DISTINCT author_id FROM proposal_comments WHERE proposal_id = $1`, proposalID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
}

func (s *PgStore) CreateProposalComment(ctx context.Context, proposalID, authorID uuid.UUID, body string) (*model.ProposalComment, error) {
	rows, err := s.pool.Query(ctx, `WITH c AS (
			INSERT INTO proposal_comments (proposal_id, author_id, body) VALUES ($1, $2, $3) RETURNING *)
		SELECT `+proposalCommentColumns+` FROM c JOIN users u ON u.id = c.author_id`, proposalID, authorID, body)
	if err != nil {
		return nil, err
	}
	c, err := pgx.CollectExactlyOneRow(rows, scanProposalComment)
	if isForeignKeyViolation(err) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}
