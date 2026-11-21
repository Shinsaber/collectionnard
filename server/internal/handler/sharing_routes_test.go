package handler_test

// Refusals of the public and shared reads (P4-2) that had none: what the
// reader may not see answers 404, admins included (audit Q-012, guard G1).

import (
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/testutil"
)

func TestPublicRoutes_Refusals(t *testing.T) {
	f, private := newSharing("private")
	_, members := newSharing("members")
	stats := "/public/collections/" + f.col.ID.String() + "/stats"
	runRouteCases(t, []routeCase{
		{"stats of a private collection (admin)", "GET", stats, testutil.AdminToken(), "", private, 404, nil},
		{"stats of a members collection (anonymous)", "GET", stats, "", "", members, 404, nil},
		{"stats of an unknown collection", "GET", "/public/collections/" + uuid.New().String() + "/stats", "", "", private, 404, nil},
		{"stats: invalid id", "GET", "/public/collections/nope/stats", "", "", private, 400, nil},
		{"stats: invalid token", "GET", stats, "not-a-jwt", "", private, 401, nil},

		{"collections of a private profile (admin)", "GET", "/public/users/user/collections", testutil.AdminToken(), "", private, 404, nil},
		{"collections of a members profile (anonymous)", "GET", "/public/users/user/collections", "", "", members, 404, nil},
		{"collections of an unknown member", "GET", "/public/users/nobody/collections", testutil.UserToken(), "", private, 404, nil},

		{"shared items: no token", "GET", "/share/items", "", "", private, 400, nil},
		{"shared stats: no token", "GET", "/share/stats", "", "", private, 400, nil},
	})
	// The token of a share link goes in the X-Token header (Phase 8, lot 5).
	srv := testutil.NewTestServer(private)
	defer srv.Close()
	for _, c := range []struct{ path, token string }{
		{"/api/v1/share/items", ""},
		{"/api/v1/share/stats", testutil.AdminToken()},
	} {
		if status, _, raw := callJSON(t, srv, "GET", c.path, c.token, nil, "X-Token", "nope"); status != 404 {
			t.Errorf("%s, unknown token: %d %s", c.path, status, raw)
		}
	}
}
