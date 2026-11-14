package handler_test

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
	"github.com/shinsaber/colec/internal/testutil"
)

// specEnum reads the enum of a property of a schema of api/openapi.yaml.
func specEnum(t *testing.T, schema, property string) []string {
	t.Helper()
	spec, err := readSpec()
	if err != nil {
		t.Fatal(err)
	}
	var s struct {
		Properties map[string]struct {
			Enum []string `yaml:"enum"`
		} `yaml:"properties"`
	}
	node := spec.Components.Schemas[schema]
	if err := node.Decode(&s); err != nil {
		t.Fatalf("schema %s: %v", schema, err)
	}
	if len(s.Properties[property].Enum) == 0 {
		t.Fatalf("schema %s: no enum on %s", schema, property)
	}
	return s.Properties[property].Enum
}

// A block is only created from a content that names its author to the reader;
// a content that does not is reported, never blocked: the block would act on
// what the author signs, and the blocker would find who they are by comparing
// before and after. Every content kind of the spec has its "author not named"
// case here, or is declared always named.
// Audit S-008
func TestCreateBlock_OnlyFromNamedContent(t *testing.T) {
	contentID, other := uuid.New(), uuid.New()
	commentOn := func(author uuid.UUID, profile, reviewVisibility string) func() *testutil.MockStore {
		return func() *testutil.MockStore {
			return &testutil.MockStore{
				GetCommentFn: func(context.Context, uuid.UUID) (*model.Comment, error) {
					return &model.Comment{ID: contentID, TargetKind: model.CommentTargetReview, TargetID: reviewID,
						AuthorID: author, AuthorProfile: profile, Author: &model.ReviewAuthor{Username: "sacha"}, Body: "x"}, nil
				},
				GetReviewFn: reviewBy(authorID, reviewVisibility, "texte"),
			}
		}
	}
	article := func(profile string) func() *testutil.MockStore {
		return func() *testutil.MockStore {
			return &testutil.MockStore{GetArticleFn: func(context.Context, uuid.UUID) (*model.Article, error) {
				return &model.Article{ID: contentID, ItemID: reviewItemID, AuthorID: authorID, AuthorProfile: profile,
					Status: model.ArticlePublished, Author: &model.ReviewAuthor{Username: "camille"}}, nil
			}}
		}
	}
	review := func(visibility string) func() *testutil.MockStore {
		return func() *testutil.MockStore {
			return &testutil.MockStore{GetReviewFn: reviewBy(authorID, visibility, "texte")}
		}
	}
	type scenario struct {
		name  string
		mock  func() *testutil.MockStore
		named bool
	}
	cases := map[string][]scenario{
		"review": {
			{"avis signé", review("public"), true},
			{"avis anonyme", review("anonymous"), false},
		},
		"comment": {
			{"commentaire d'un membre au profil visible", commentOn(other, "public", "public"), true},
			{"commentaire « Un membre »", commentOn(other, "private", "public"), false},
			{"réponse de l'auteur d'un avis anonyme", commentOn(authorID, "public", "anonymous"), false},
		},
		"article": {
			{"article d'un membre au profil visible", article("members"), true},
			{"article « Un membre »", article("private"), false},
		},
		"recommendation": {
			{"expéditeur au profil privé", func() *testutil.MockStore {
				return &testutil.MockStore{GetRecommendationFn: func(_ context.Context, id, to uuid.UUID) (*model.Recommendation, error) {
					return &model.Recommendation{ID: id, SenderID: authorID}, nil
				}}
			}, true},
		},
		"friend_request": {
			{"demandeur au profil privé", func() *testutil.MockStore {
				return &testutil.MockStore{GetFriendRequestFn: func(_ context.Context, me, id uuid.UUID) (*model.Friendship, error) {
					return &model.Friendship{ID: id, Status: model.FriendPending, Incoming: true, OtherID: authorID, OtherProfile: "private"}, nil
				}}
			}, true},
		},
	}
	// The sender of a recommendation and of a friend request named themselves.
	alwaysNamed := map[string]bool{"recommendation": true, "friend_request": true}

	kinds := specEnum(t, "BlockCreate", "content_kind")
	for _, kind := range kinds {
		scenarios, unnamed := cases[kind], false
		if len(scenarios) == 0 {
			t.Errorf("content_kind %q de la spec sans cas : dire ici si ce contenu nomme toujours son auteur", kind)
		}
		for _, sc := range scenarios {
			var blocked uuid.UUID
			mock := sc.mock()
			mock.BlockUserFn = func(_ context.Context, _, id uuid.UUID) (*model.Block, error) {
				blocked = id
				return &model.Block{ID: uuid.New(), BlockedID: id, BlockedProfile: "private"}, nil
			}
			resp, raw := callReview(t, mock, "POST", "/me/blocks", testutil.UserToken(),
				`{"content_kind":"`+kind+`","content_id":"`+contentID.String()+`"}`)
			if sc.named {
				if resp.StatusCode != http.StatusCreated || blocked == uuid.Nil {
					t.Errorf("%s, %s : %d %s", kind, sc.name, resp.StatusCode, raw)
				}
				continue
			}
			unnamed = true
			if resp.StatusCode != http.StatusUnprocessableEntity || !strings.Contains(raw, `"author_not_named"`) || blocked != uuid.Nil {
				t.Errorf("%s, %s : attendu 422 author_not_named sans blocage, reçu %d %s (bloqué : %s)", kind, sc.name, resp.StatusCode, raw, blocked)
			}
		}
		if !unnamed && !alwaysNamed[kind] {
			t.Errorf("content_kind %q : aucun cas « auteur non nommé »", kind)
		}
	}
	for kind := range cases {
		if !slices.Contains(kinds, kind) {
			t.Errorf("cas %q sans content_kind dans la spec : le retirer", kind)
		}
	}
}

// Point of lot E settled on 2026-11-14: blocking an account that vanished
// answers 404, never the raw foreign-key error. Blocking must not tell an
// account that exists from one that does not: unknown, disabled, hidden from
// the reader or gone since it was read, the answer is the same, byte for byte.
func TestCreateBlock_SameAnswerForEveryUnreachableAccount(t *testing.T) {
	disabledAt := time.Now()
	user := func(u *model.User) func(context.Context, string) (*model.User, string, error) {
		return func(context.Context, string) (*model.User, string, error) {
			if u == nil {
				return nil, "", store.ErrNotFound
			}
			return u, "", nil
		}
	}
	cases := map[string]*testutil.MockStore{
		"unknown":  {GetUserByUsernameFn: user(nil)},
		"disabled": {GetUserByUsernameFn: user(&model.User{ID: authorID, Username: "camille", ProfileVisibility: "public", DisabledAt: &disabledAt})},
		"hidden":   {GetUserByUsernameFn: user(&model.User{ID: authorID, Username: "camille", ProfileVisibility: "private"})},
		"gone since read": {
			GetUserByUsernameFn: user(&model.User{ID: authorID, Username: "camille", ProfileVisibility: "public"}),
			BlockUserFn: func(context.Context, uuid.UUID, uuid.UUID) (*model.Block, error) {
				return nil, store.ErrNotFound
			},
		},
	}
	answers := map[string]string{}
	for name, mock := range cases {
		resp, raw := callReview(t, mock, "POST", "/me/blocks", testutil.UserToken(), `{"username":"camille"}`)
		if resp.StatusCode != http.StatusNotFound {
			t.Errorf("%s: %d %s", name, resp.StatusCode, raw)
		}
		answers[raw] = name
	}
	if len(answers) != 1 {
		t.Errorf("the answers tell the accounts apart: %v", answers)
	}
}
