package handler_test

// Routes of the proposals (P4-3b) that lacked a success or a refusal: read by
// their author, or by a catalog editor once submitted; decided by a catalog
// editor who is not their author (audit Q-012, guard G1).

import (
	"bytes"
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

type proposalCalls struct {
	decided, reviewer uuid.UUID
	status, comment   string
	withdrawn         uuid.UUID
	notified          []uuid.UUID
	notifiedKind      string
}

// proposalMock: proposal someID of UserID, in the given status; ErrNotFound for
// any other id.
func proposalMock(status string, c *proposalCalls) *testutil.MockStore {
	return &testutil.MockStore{
		GetProposalFn: func(_ context.Context, id uuid.UUID) (*model.Proposal, error) {
			if id != someID {
				return nil, store.ErrNotFound
			}
			return sampleProposal(status), nil
		},
		ReviewProposalFn: func(_ context.Context, id uuid.UUID, st string, reviewer uuid.UUID, comment string) (*model.Proposal, error) {
			c.decided, c.status, c.reviewer, c.comment = id, st, reviewer, comment
			return sampleProposal(st), nil
		},
		WithdrawProposalFn: func(_ context.Context, id uuid.UUID) (*model.Proposal, error) {
			if status == model.ProposalAccepted {
				return nil, store.ErrConflict // guarded in SQL
			}
			c.withdrawn = id
			return sampleProposal(model.ProposalWithdrawn), nil
		},
		ListProposalCommentsFn: func(_ context.Context, id uuid.UUID, _ model.Pagination) ([]model.ProposalComment, int, error) {
			return []model.ProposalComment{{ID: uuid.New(), ProposalID: id, AuthorID: testutil.ContributorID,
				Author: model.Owner{Username: "contrib"}, Body: "Source ?"}}, 1, nil
		},
		CreateNotificationsFn: func(_ context.Context, users []uuid.UUID, kind string, _ any) error {
			c.notified, c.notifiedKind = users, kind
			return nil
		},
	}
}

func TestProposalReadRoutes(t *testing.T) {
	c := &proposalCalls{}
	draft := proposalMock(model.ProposalDraft, c)
	pending := proposalMock(model.ProposalPending, c)
	path := "/proposals/" + someID.String()
	isProposal := func(t *testing.T, b []byte) {
		var p model.Proposal
		if json.Unmarshal(b, &p) != nil || p.ID != someID {
			t.Errorf("proposal: %s", b)
		}
	}
	runRouteCases(t, []routeCase{
		{"my draft", "GET", path, testutil.UserToken(), "", draft, 200, isProposal},
		{"a submitted proposal (contributor)", "GET", path, testutil.ContributorToken(), "", pending, 200, isProposal},
		{"the proposal of someone else (member)", "GET", path, tokenFor(t, authorID, "user"), "", pending, 404, nil},
		{"the proposal of someone else (moderator: no catalog editor)", "GET", path, testutil.ModeratorToken(), "", pending, 404, nil},
		{"unknown proposal", "GET", "/proposals/" + otherID.String(), testutil.UserToken(), "", draft, 404, nil},
		{"invalid id", "GET", "/proposals/nope", testutil.UserToken(), "", draft, 400, nil},
		{"anonymous", "GET", path, "", "", draft, 401, nil},

		{"discussion of my draft", "GET", path + "/comments", testutil.UserToken(), "", draft, 200,
			func(t *testing.T, b []byte) {
				if !bytes.Contains(b, []byte("Source ?")) || !bytes.Contains(b, []byte(`"contrib"`)) || !bytes.Contains(b, []byte(`"total":1`)) {
					t.Errorf("comments: %s", b)
				}
			}},
		{"discussion of a submitted proposal (admin)", "GET", path + "/comments", testutil.AdminToken(), "", pending, 200, nil},
		{"discussion of a draft of someone else (admin included)", "GET", path + "/comments", testutil.AdminToken(), "", draft, 404, nil},
		{"discussion anonymous", "GET", path + "/comments", "", "", draft, 401, nil},
	})
}

func TestProposalDecisionRoutes(t *testing.T) {
	c := &proposalCalls{}
	pending := proposalMock(model.ProposalPending, c)
	accepted := proposalMock(model.ProposalAccepted, c)
	ownPending := proposalMock(model.ProposalPending, c)
	ownPending.SessionStateFn = asRole(model.RoleContributor)
	draft := proposalMock(model.ProposalDraft, c)
	path := "/proposals/" + someID.String()
	decided := func(status, kind string) func(t *testing.T, b []byte) {
		return func(t *testing.T, b []byte) {
			if c.decided != someID || c.status != status || c.reviewer != testutil.ContributorID || c.comment != "Pas de source" {
				t.Errorf("decision: %+v", *c)
			}
			if c.notifiedKind != kind || len(c.notified) != 1 || c.notified[0] != testutil.UserID {
				t.Errorf("author told: %v %s", c.notified, c.notifiedKind)
			}
			*c = proposalCalls{}
		}
	}
	comment := `{"comment":"  Pas de source "}`
	runRouteCases(t, []routeCase{
		{"reject (contributor)", "POST", path + "/reject", testutil.ContributorToken(), comment, pending, 200,
			decided(model.ProposalRejected, model.NotifyProposalRejected)},
		{"request changes (contributor)", "POST", path + "/request-changes", testutil.ContributorToken(), comment, pending, 200,
			decided(model.ProposalChangesRequested, model.NotifyProposalChangesRequested)},
		{"request changes (member)", "POST", path + "/request-changes", tokenFor(t, authorID, "user"), comment, pending, 403, nil},
		// The author (UserID) is a contributor here: the role comes from the account, not from the token (audit S-022).
		{"request changes on my own proposal", "POST", path + "/request-changes", testutil.UserToken(), comment, ownPending, 403,
			codeIs("own_proposal")},
		{"request changes on a decided proposal", "POST", path + "/request-changes", testutil.AdminToken(), comment, accepted, 409, nil},
		{"request changes without a comment", "POST", path + "/request-changes", testutil.AdminToken(), `{"comment":" "}`, pending, 400, nil},
		{"request changes on a draft: invisible", "POST", path + "/request-changes", testutil.AdminToken(), comment, draft, 404, nil},
		{"request changes anonymous", "POST", path + "/request-changes", "", comment, pending, 401, nil},

		{"withdraw my proposal", "POST", path + "/withdraw", testutil.UserToken(), "", pending, 200,
			func(t *testing.T, b []byte) {
				if c.withdrawn != someID || !bytes.Contains(b, []byte(`"withdrawn"`)) {
					t.Errorf("withdrawn %s: %s", c.withdrawn, b)
				}
			}},
		{"withdraw a decided proposal", "POST", path + "/withdraw", testutil.UserToken(), "", accepted, 409, nil},
		{"withdraw the proposal of someone else (contributor)", "POST", path + "/withdraw", testutil.ContributorToken(), "", pending, 404, nil},

		{"submit twice", "POST", path + "/submit", testutil.UserToken(), "", pending, 409, nil},
		{"submit an empty catalog proposal", "POST", path + "/submit", testutil.UserToken(), "", draft, 400, nil},
		{"submit the proposal of someone else", "POST", path + "/submit", testutil.ContributorToken(), "", pending, 404, nil},
		{"submit anonymous", "POST", path + "/submit", "", "", draft, 401, nil},
	})
}
