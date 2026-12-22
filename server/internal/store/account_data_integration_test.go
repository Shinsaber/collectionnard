//go:build integration

package store_test

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// Droits sur ses données (Phase 8, lot 2 : décisions 5 à 7).

// accountWorld is a member with something in most tables that name a member,
// made by the store's own methods in a copy of the seed, and a friend who
// reviews, lends, reserves a gift on the member's wish list.
type accountWorld struct {
	st                     *store.PgStore
	conn                   *pgx.Conn
	member, friend         *model.User
	item                   *model.Item
	review, friendReview   *model.Review
	comment                *model.Comment
	article                *model.Article
	reservation, borrowing uuid.UUID
}

func newAccountWorld(t *testing.T, name string) *accountWorld {
	t.Helper()
	url := createDatabase(t, name, seedDBName)
	st, err := store.NewPgStore(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(st.Close)
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(ctx) })
	w := &accountWorld{st: st, conn: conn}
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	w.member = member(t, st, "acc_member", model.RoleUser)
	w.friend = member(t, st, "acc_friend", model.RoleUser)
	w.item, _ = reviewedItem(t, st)
	write := model.ReviewWrite{Rating: 7, Body: "avis du membre", Lang: "fr", Visibility: "public"}
	w.review, err = st.PutReview(ctx, w.item.ID, w.member.ID, write)
	must(err)
	write.Rating, write.Body = 9, "avis de l'ami"
	w.friendReview, err = st.PutReview(ctx, w.item.ID, w.friend.ID, write)
	must(err)
	w.comment, err = st.CreateComment(ctx, "review", w.friendReview.ID, w.member.ID, "commentaire du membre")
	must(err)
	must(st.SetReaction(ctx, w.friendReview.ID, w.member.ID, "interesting", true))
	w.article, err = st.CreateArticle(ctx, w.item.ID, w.member.ID,
		model.ArticleWrite{Title: "Article du membre", URL: "https://example.org/a", Lang: "fr"}, model.ArticlePublished)
	must(err)
	_, err = st.CreateReport(ctx, w.member.ID, model.ReportCreate{TargetKind: "review", TargetID: w.friendReview.ID, Reason: "spam"})
	must(err)
	fr, err := st.RequestFriend(ctx, w.member.ID, w.friend.ID)
	must(err)
	_, err = st.AcceptFriendRequest(ctx, w.friend.ID, fr.ID)
	must(err)

	// Liste de souhaits du membre, où l'ami réserve un cadeau (jamais montré au membre).
	wishes, err := st.CreateCollection(ctx, w.member.ID, model.CollectionCreate{Name: "Envies", CollectionTypeID: wishlistType})
	must(err)
	one := 1
	wish, err := st.AddCollectionItem(ctx, wishes.ID, model.CollectionItemAdd{ItemID: itemDVD, Attributes: json.RawMessage(`{}`), Quantity: &one})
	must(err)
	later := time.Now().AddDate(0, 0, 30).Format("2006-01-02")
	r, err := st.CreateReservation(ctx, wish.ID, w.friend.ID, 1, later, "note de l'ami")
	must(err)
	w.reservation = r.ID
	_, err = st.CreateShareLink(ctx, wishes.ID, "hash-du-lien")
	must(err)

	// L'ami prête au membre, avec une note qu'il garde pour lui.
	shelf, err := st.CreateCollection(ctx, w.friend.ID, model.CollectionCreate{Name: "Étagère", CollectionTypeID: ownershipType})
	must(err)
	lot, err := st.AddCollectionItem(ctx, shelf.ID, model.CollectionItemAdd{ItemID: itemDVD, Attributes: json.RawMessage(`{}`), Quantity: &one})
	must(err)
	loan, err := st.CreateLoan(ctx, lot.ID, model.LoanInput{Quantity: 1, BorrowerID: &w.member.ID, BorrowerName: w.member.Username, Note: "note du prêteur"})
	must(err)
	w.borrowing = loan.ID
	must(st.CreateNotifications(ctx, []uuid.UUID{w.member.ID}, "loan_overdue", map[string]any{}))
	return w
}

// references counts, column by column, the rows that still name the account:
// every foreign key to users, read from the schema.
func (w *accountWorld) references(t *testing.T, id uuid.UUID) map[string]int {
	t.Helper()
	rows, err := w.conn.Query(ctx, `SELECT c.conrelid::regclass::text, a.attname FROM pg_constraint c
		JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
		WHERE c.contype = 'f' AND c.confrelid = 'users'::regclass`)
	if err != nil {
		t.Fatal(err)
	}
	cols, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) ([2]string, error) {
		var c [2]string
		return c, r.Scan(&c[0], &c[1])
	})
	if err != nil {
		t.Fatal(err)
	}
	found := map[string]int{}
	for _, c := range cols {
		var n int
		if err := w.conn.QueryRow(ctx, fmt.Sprintf(`SELECT count(*) FROM %s WHERE %s = $1`, c[0], c[1]), id).Scan(&n); err != nil {
			t.Fatal(err)
		}
		if n > 0 {
			found[c[0]+"."+c[1]] = n
		}
	}
	return found
}

func (w *accountWorld) count(t *testing.T, query string, args ...any) int {
	t.Helper()
	var n int
	if err := w.conn.QueryRow(ctx, query, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func (w *accountWorld) ghost(t *testing.T) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := w.conn.QueryRow(ctx, `SELECT id FROM users WHERE ghost`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// After a deletion, nothing names the account any more; its identifiers stay
// in closed_accounts; the « membre supprimé » account never shows.
func (w *accountWorld) checkGone(t *testing.T) {
	t.Helper()
	if refs := w.references(t, w.member.ID); len(refs) > 0 {
		t.Errorf("rows still naming the deleted account: %v", refs)
	}
	if n := w.count(t, `SELECT count(*) FROM users WHERE id = $1`, w.member.ID); n != 0 {
		t.Error("the account row remains")
	}
	var email string
	if err := w.conn.QueryRow(ctx, `SELECT email FROM closed_accounts WHERE user_id = $1 AND NOT closed_by_admin`,
		w.member.ID).Scan(&email); err != nil || email != w.member.Email {
		t.Errorf("closed account: %v %q", err, email)
	}
	users, _, err := w.st.ListUsers(ctx, model.Pagination{Page: 1, PerPage: 100})
	if err != nil {
		t.Fatal(err)
	}
	for _, u := range users {
		if strings.HasPrefix(u.Username, "~") {
			t.Errorf("the « membre supprimé » account is listed: %+v", u)
		}
	}
	if _, _, err := w.st.GetUserByUsername(ctx, "~deleted"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("the « membre supprimé » account must not sign in: %v", err)
	}
	if err := w.st.DeleteAccount(ctx, w.ghost(t), true, true); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("the « membre supprimé » account cannot be deleted: %v", err)
	}
	// Le prêt reste chez le prêteur, sous le nom figé ; le cadeau réservé part avec la liste.
	if n := w.count(t, `SELECT count(*) FROM loans WHERE id = $1 AND borrower_id IS NULL AND borrower_name = $2`,
		w.borrowing, w.member.Username); n != 1 {
		t.Error("the loan must stay with the lender, the borrower's name frozen")
	}
	if n := w.count(t, `SELECT count(*) FROM gift_reservations WHERE id = $1`, w.reservation); n != 0 {
		t.Error("a reservation on the deleted wish list remains")
	}
	if n := w.count(t, `SELECT count(*) FROM reports WHERE reporter_id = $1 AND target_id = $2`, w.ghost(t), w.friendReview.ID); n != 1 {
		t.Error("the report must stay with the moderation (decision 7)")
	}
}

func TestDeleteAccount_Anonymise(t *testing.T) {
	w := newAccountWorld(t, "colec_test_delete_anon")
	if err := w.st.DeleteAccount(ctx, w.member.ID, false, false); err != nil {
		t.Fatal(err)
	}
	w.checkGone(t)
	ghost := w.ghost(t)
	// Avis, commentaire, article et réaction restent, sous le compte « membre supprimé » : la note compte toujours.
	if n := w.count(t, `SELECT count(*) FROM reviews WHERE id = $1 AND user_id = $2 AND anonymized AND rating = 7`, w.review.ID, ghost); n != 1 {
		t.Error("the review must be anonymised, its rating kept")
	}
	if n := w.count(t, `SELECT count(*) FROM comments WHERE id = $1 AND author_id = $2 AND body = 'commentaire du membre'`, w.comment.ID, ghost); n != 1 {
		t.Error("the comment must be anonymised, its text kept")
	}
	if n := w.count(t, `SELECT count(*) FROM item_articles WHERE id = $1 AND author_id = $2`, w.article.ID, ghost); n != 1 {
		t.Error("the article must be anonymised")
	}
	if n := w.count(t, `SELECT count(*) FROM review_reactions WHERE review_id = $1 AND user_id = $2`, w.friendReview.ID, ghost); n != 1 {
		t.Error("the reaction must stay counted")
	}
	// L'avis anonymisé reste lu par les autres membres ; son compte a un profil privé, que signedFor ne nomme jamais.
	reviews, _, err := w.st.ListItemReviews(ctx, w.item.ID,
		model.ReviewListParams{Viewer: w.friend.ID, Levels: []string{"members", "public"}}, model.Pagination{Page: 1, PerPage: 10})
	if err != nil {
		t.Fatal(err)
	}
	listed := false
	for _, rv := range reviews {
		listed = listed || (rv.ID == w.review.ID && rv.UserID == ghost)
	}
	if !listed {
		t.Error("the anonymised review must still be listed")
	}
	if n := w.count(t, `SELECT count(*) FROM users WHERE id = $1 AND profile_visibility = 'private'`, ghost); n != 1 {
		t.Error("the « membre supprimé » profile must be private")
	}
}

func TestDeleteAccount_Erase(t *testing.T) {
	w := newAccountWorld(t, "colec_test_delete_erase")
	if err := w.st.DeleteAccount(ctx, w.member.ID, true, false); err != nil {
		t.Fatal(err)
	}
	w.checkGone(t)
	ghost := w.ghost(t)
	if n := w.count(t, `SELECT count(*) FROM reviews WHERE id = $1`, w.review.ID); n != 0 {
		t.Error("the review must be erased")
	}
	// Le commentaire garde sa place vide dans le fil, comme supprimé par son auteur.
	if n := w.count(t, `SELECT count(*) FROM comments WHERE id = $1 AND author_id = $2 AND body = '' AND deleted_at IS NOT NULL`,
		w.comment.ID, ghost); n != 1 {
		t.Error("the comment must become an empty trace")
	}
	if n := w.count(t, `SELECT count(*) FROM item_articles WHERE id = $1`, w.article.ID); n != 0 {
		t.Error("the article must be erased")
	}
	if n := w.count(t, `SELECT count(*) FROM review_reactions WHERE review_id = $1`, w.friendReview.ID); n != 0 {
		t.Error("the reaction must be erased")
	}
	if n := w.count(t, `SELECT count(*) FROM reviews WHERE id = $1`, w.friendReview.ID); n != 1 {
		t.Error("the friend's review must stay")
	}
}

// Audit C-026 : un changement d'adresse rend l'adresse remplacée, que garde sa trace ; une adresse prise est refusée
// sans rien changer ; ni un compte inconnu ni le compte « membre supprimé » ne changent d'adresse.
func TestChangeEmail(t *testing.T) {
	url := createDatabase(t, "colec_test_change_email", seedDBName)
	st, err := store.NewPgStore(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(st.Close)
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(ctx) })
	a := member(t, st, "courriel", model.RoleUser)
	b := member(t, st, "autre", model.RoleUser)

	next := "nouvelle-" + a.Email
	u, previous, err := st.ChangeEmail(ctx, a.ID, next)
	if err != nil || previous != a.Email || u.Email != next || u.ID != a.ID {
		t.Fatalf("change: %+v %q %v", u, previous, err)
	}
	if _, _, err := st.ChangeEmail(ctx, a.ID, b.Email); !errors.Is(err, store.ErrConflict) {
		t.Errorf("address of another account: %v", err)
	}
	if got, err := st.GetUserByID(ctx, a.ID); err != nil || got.Email != next {
		t.Errorf("a refused change changed the address: %+v %v", got, err)
	}
	if _, _, err := st.ChangeEmail(ctx, uuid.New(), "inconnu@example.org"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown account: %v", err)
	}
	if err := st.DeleteAccount(ctx, b.ID, false, false); err != nil {
		t.Fatal(err)
	}
	var ghost uuid.UUID
	if err := conn.QueryRow(ctx, `SELECT id FROM users WHERE ghost`).Scan(&ghost); err != nil {
		t.Fatal(err)
	}
	if _, _, err := st.ChangeEmail(ctx, ghost, "fantome@example.org"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("the deleted member account: %v", err)
	}
}

func TestDeleteAccount_Refusals(t *testing.T) {
	w := newAccountWorld(t, "colec_test_delete_refusals")
	if err := w.st.DeleteAccount(ctx, uuid.New(), false, false); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown account: %v", err)
	}
	admin, _, err := w.st.GetUserByUsername(ctx, "admin")
	if err != nil {
		t.Fatal(err)
	}
	if err := w.st.DeleteAccount(ctx, admin.ID, false, false); !errors.Is(err, store.ErrLastAdmin) {
		t.Errorf("the last active admin: %v", err)
	}
	other := member(t, w.st, "acc_admin", model.RoleAdmin)
	if err := w.st.DeleteAccount(ctx, admin.ID, false, false); err != nil {
		t.Errorf("an admin with another one left: %v", err)
	}
	if err := w.st.DeleteAccount(ctx, other.ID, false, false); !errors.Is(err, store.ErrLastAdmin) {
		t.Errorf("the new last admin: %v", err)
	}
}

func TestExportAccount(t *testing.T) {
	w := newAccountWorld(t, "colec_test_export_account")
	out, err := exportAccount(w.st, w.member.ID)
	if err != nil {
		t.Fatal(err)
	}
	var account map[string]any
	if err := json.Unmarshal(out["users"], &account); err != nil || account["username"] != w.member.Username {
		t.Fatalf("account: %v %s", err, out["users"])
	}
	if _, ok := account["password"]; ok {
		t.Error("the password hash must not leave")
	}
	rows := func(section string) []map[string]any {
		t.Helper()
		var list []map[string]any
		if err := json.Unmarshal(out[section], &list); err != nil {
			t.Fatalf("%s: %v %s", section, err, out[section])
		}
		return list
	}
	for section, want := range map[string]int{
		"reviews": 1, "comments": 1, "item_articles": 1, "review_reactions": 1, "reports": 1,
		"friendships": 1, "collections": 1, "collection_items": 1, "share_links": 1, "borrowings": 1,
		"notifications": 1, "gift_reservations": 0, "received_gifts": 0,
	} {
		if got := len(rows(section)); got != want {
			t.Errorf("%s: %d rows, want %d", section, got, want)
		}
	}
	// Trouvé avec l'audit Q-028 : les sections sans clé secrète sortaient en listes de null (`jsonb - NULL`), que les
	// comptes de lignes ci-dessus ne voyaient pas. Chaque ligne de chaque section est un objet qui dit quelque chose.
	for section := range out {
		if section == "users" {
			continue
		}
		for i, row := range rows(section) {
			if len(row) == 0 {
				t.Errorf("%s: row %d is empty or null", section, i)
			}
		}
	}
	if c := rows("collections"); len(c) != 1 || c[0]["name"] == nil {
		t.Errorf("collections: %v", c)
	}
	// Jamais un jeton, ni ce qu'un autre garde pour lui.
	if _, ok := rows("share_links")[0]["token_hash"]; ok {
		t.Error("the hash of a share link must not leave")
	}
	if _, ok := rows("borrowings")[0]["note"]; ok {
		t.Error("the note of the lender must not leave")
	}
	if strings.Contains(string(out["received_gifts"])+string(out["gift_reservations"]), "note de l'ami") {
		t.Error("a reservation on the member's wish list must stay hidden from them")
	}
	// Une fois remis, le cadeau apparaît, sans la note de l'offrant.
	if _, err := w.conn.Exec(ctx, `UPDATE gift_reservations SET status = 'given', given_at = now() WHERE id = $1`, w.reservation); err != nil {
		t.Fatal(err)
	}
	out, _ = exportAccount(w.st, w.member.ID)
	if got := rows("received_gifts"); len(got) != 1 || got[0]["note"] != nil {
		t.Errorf("a gift handed over: %v", got)
	}
	if _, err := exportAccount(w.st, uuid.New()); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown account: %v", err)
	}
}

// Audit S-017 : l'export ne désigne jamais qui a masqué les contenus du membre ni qui a traité ses signalements ; par
// recoupement (ses amis, ses emprunteurs), l'identifiant d'un modérateur de son entourage le nommerait.
func TestExportAccount_NamesNoModerator(t *testing.T) {
	w := newAccountWorld(t, "colec_test_export_moderator")
	mod := member(t, w.st, "acc_mod", model.RoleModerator)
	for kind, id := range map[string]uuid.UUID{
		model.ReportTargetReview: w.review.ID, model.ReportTargetComment: w.comment.ID,
		model.ReportTargetArticle: w.article.ID,
	} {
		if _, err := w.st.Moderate(ctx, kind, id, mod.ID, model.ModerationHide, "Hors sujet", model.GroundTerms); err != nil {
			t.Fatalf("hide %s: %v", kind, err)
		}
	}
	// Masquer l'avis de l'ami traite le signalement que le membre en avait fait.
	if _, err := w.st.Moderate(ctx, model.ReportTargetReview, w.friendReview.ID, mod.ID, model.ModerationHide, "Spam", model.GroundTerms); err != nil {
		t.Fatal(err)
	}
	if n := w.count(t, `SELECT count(*) FROM reports WHERE reporter_id = $1 AND handled_by = $2`, w.member.ID, mod.ID); n != 1 {
		t.Fatalf("the report of the member must be handled by the moderator: %d", n)
	}
	out, err := exportAccount(w.st, w.member.ID)
	if err != nil {
		t.Fatal(err)
	}
	for section, rows := range out {
		if strings.Contains(string(rows), mod.ID.String()) {
			t.Errorf("section %s names the moderator: %s", section, rows)
		}
	}
	var reviews []map[string]any
	if err := json.Unmarshal(out["reviews"], &reviews); err != nil || len(reviews) != 1 || reviews[0]["hidden_at"] == nil {
		t.Errorf("the hidden review stays in the export, with its date: %v %s", err, out["reviews"])
	}
}

// Audit Q-028 : l'historique d'un contributeur ne recopie pas dans son export les instantanés complets de chaque
// écriture (avant / après : le contenu du catalogue, pas ce qui le nomme) ; 5 000 écritures pèsent quelques
// centaines d'octets chacune, et toutes sont là.
func TestExportAccount_HistoryWithoutSnapshots(t *testing.T) {
	w := newAccountWorld(t, "colec_test_export_history")
	const writes = 5000
	if _, err := w.conn.Exec(ctx, `INSERT INTO item_history (item_id, version, item_type_id, user_id, origin, before, after)
		SELECT gen_random_uuid(), 1, gen_random_uuid(), $1, 'import', jsonb_build_object('title', repeat('a', 2000)),
			jsonb_build_object('title', repeat('b', 2000)) FROM generate_series(1, $2)`, w.member.ID, writes); err != nil {
		t.Fatal(err)
	}
	out, err := exportAccount(w.st, w.member.ID)
	if err != nil {
		t.Fatal(err)
	}
	var history []map[string]any
	if err := json.Unmarshal(out["item_history"], &history); err != nil {
		t.Fatal(err)
	}
	if len(history) < writes {
		t.Fatalf("%d writes in the export, want at least %d", len(history), writes)
	}
	for _, key := range []string{"before", "after"} {
		if _, ok := history[0][key]; ok {
			t.Errorf("the history carries %q", key)
		}
	}
	for _, key := range []string{"item_id", "version", "origin", "created_at"} {
		if _, ok := history[0][key]; !ok {
			t.Errorf("the history lost %q", key)
		}
	}
	if size := len(out["item_history"]); size > 400*writes {
		t.Errorf("history of %d writes: %d bytes", writes, size)
	}
}

// accountSink collects the export of an account by section, as the tests read it.
type accountSink struct {
	out     map[string]json.RawMessage
	section string
	rows    []json.RawMessage
}

func (s *accountSink) Account(account json.RawMessage) error {
	s.out["users"] = account
	return nil
}

func (s *accountSink) Section(name string) error {
	s.end()
	s.section, s.rows = name, []json.RawMessage{}
	return nil
}

func (s *accountSink) Row(row json.RawMessage) error {
	s.rows = append(s.rows, row)
	return nil
}

func (s *accountSink) end() {
	if s.section != "" {
		s.out[s.section], _ = json.Marshal(s.rows)
	}
}

// exportAccount returns the export of an account by section: "users", then the list of each section.
func exportAccount(st *store.PgStore, id uuid.UUID) (map[string]json.RawMessage, error) {
	sink := &accountSink{out: map[string]json.RawMessage{}}
	if err := st.ExportAccount(ctx, id, sink); err != nil {
		return nil, err
	}
	sink.end()
	return sink.out, nil
}
