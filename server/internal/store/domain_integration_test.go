//go:build integration

package store_test

import (
	"encoding/json"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/dbmigrate"
	"github.com/shinsaber/colec/internal/domains"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/store"
)

// freshStore creates an empty migrated database (dropped at the end of the test).
func freshStore(t *testing.T, name string) *store.PgStore {
	t.Helper()
	st, _ := freshStoreURL(t, name)
	return st
}

// freshStoreURL also returns the address of the database, for what a test reads or holds outside the store.
func freshStoreURL(t *testing.T, name string) (*store.PgStore, string) {
	t.Helper()
	dbURL := createDatabase(t, name, "")
	if err := dbmigrate.Migrate(ctx, dbURL, migrationsDir); err != nil {
		t.Fatal(err)
	}
	st, err := store.NewPgStore(ctx, dbURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(st.Close)
	return st, dbURL
}

func outcomes(rep *model.DomainInstallReport) map[string]int {
	out := map[string]int{}
	for _, e := range rep.Entries {
		out[e.Outcome]++
	}
	return out
}

func TestInstallDomain(t *testing.T) {
	st := freshStore(t, "colec_test_domains")
	books, err := domains.Get("books")
	if err != nil || books == nil {
		t.Fatal(err)
	}
	comic := uuid.MustParse("b0000000-0000-0000-0000-000000000013")

	// Simulation : rien d'écrit.
	rep, err := st.InstallDomain(ctx, books, true)
	if err != nil || rep.Applied || len(rep.Errors) != 0 {
		t.Fatalf("dry run: %v %+v", err, rep)
	}
	if _, err := st.GetItemType(ctx, comic); err == nil {
		t.Fatal("dry run wrote the types")
	}

	// Première installation, précédée du paquet requis « common », dont les relations vers les œuvres attendent les types de books.
	rep, err = st.InstallDomain(ctx, books, false)
	if err != nil || !rep.Applied || len(rep.Errors) != 0 {
		t.Fatalf("install: %v %+v", err, rep)
	}
	created := len(books.ItemTypes) + len(books.RelationTypes) + len(books.ReviewTypes)
	if o := outcomes(rep); o[model.DomainCreated] != created || o[model.DomainSkipped] != 0 {
		t.Errorf("first install: %v", o)
	}
	if len(rep.Required) != 1 || rep.Required[0].Domain != "common" || !rep.Required[0].Applied || outcomes(rep.Required[0])[model.DomainSkipped] != 5 {
		t.Errorf("required: %+v", rep.Required)
	}
	// Réinstallation : rien à changer, common déjà là.
	if rep, _ = st.InstallDomain(ctx, books, false); outcomes(rep)[model.DomainUnchanged] != created || len(rep.Required) != 0 {
		t.Errorf("reinstall: %v", outcomes(rep))
	}
	// tv installé ensuite : les relations communes laissées de côté sont ajoutées, work → Series compris.
	if _, err := st.InstallDomains(ctx, "tv"); err != nil {
		t.Fatal(err)
	}
	common, _ := domains.Get("common")
	soundtrackOf := uuid.MustParse("c0000000-0000-0000-0000-000000000017")
	for _, rt := range common.RelationTypes {
		if _, err := st.GetRelationType(ctx, rt.ID); (err != nil) != (rt.ID == soundtrackOf) {
			t.Errorf("%s after tv: %v", rt.Name, err)
		}
	}
	// La bande originale attend l'album ; les crédits et les interprètes s'ouvrent alors aux deux types.
	if _, err := st.InstallDomains(ctx, "music"); err != nil {
		t.Fatal(err)
	}
	if rt, err := st.GetRelationType(ctx, soundtrackOf); err != nil || len(rt.SourceItemTypeIDs) != 1 || len(rt.TargetItemTypeIDs) != 2 {
		t.Errorf("soundtrack_of after music: %+v %v", rt, err)
	}
	for _, id := range []string{"c0000000-0000-0000-0000-000000000030", "c0000000-0000-0000-0000-000000000020"} {
		if rt, err := st.GetRelationType(ctx, uuid.MustParse(id)); err != nil || len(rt.TargetItemTypeIDs) != 2 {
			t.Errorf("%s vers Personne et Artiste : %+v %v", id, rt, err)
		}
	}

	// Modifications locales : renommage et champ ajouté.
	ct, _ := st.GetItemType(ctx, comic)
	var schema map[string]any
	_ = json.Unmarshal(ct.AttributesSchema, &schema)
	schema["properties"].(map[string]any)["shelf"] = map[string]any{"type": "string"}
	raw, _ := json.Marshal(schema)
	name := "bd"
	if _, err := st.UpdateItemType(ctx, comic, model.ItemTypeUpdate{Name: &name, AttributesSchema: raw}); err != nil {
		t.Fatal(err)
	}
	list, _ := st.ListDomains(ctx)
	for _, d := range list {
		if d.ID == "books" && (d.Status != model.DomainUpToDate || !d.ModifiedLocally) {
			t.Errorf("books state: %+v", d)
		}
		if d.ID == "collections" && d.Status != model.DomainNotInstalled {
			t.Errorf("collections state: %+v", d)
		}
	}

	// Version 2 du paquet : un champ ajouté à Comic, le nom changé aussi.
	v2 := *books
	v2.PackageVersion = books.PackageVersion + 1
	v2.ItemTypes = slices.Clone(books.ItemTypes)
	for i, it := range v2.ItemTypes {
		if it.ID != comic {
			continue
		}
		var s map[string]any
		_ = json.Unmarshal(it.AttributesSchema, &s)
		s["properties"].(map[string]any)["isbn"] = map[string]any{"type": "string"}
		v2.ItemTypes[i].AttributesSchema, _ = json.Marshal(s)
		v2.ItemTypes[i].Name = "Comics"
	}
	rep, err = st.InstallDomain(ctx, &v2, false)
	if err != nil || !rep.Applied {
		t.Fatalf("v2: %v %+v", err, rep)
	}
	for _, e := range rep.Entries {
		if e.ID == comic && (e.Outcome != model.DomainMerged || !slices.Equal(e.Conflicts, []string{"name"})) {
			t.Errorf("Comic v2: %+v", e)
		}
	}
	got, _ := st.GetItemType(ctx, comic)
	var merged map[string]any
	_ = json.Unmarshal(got.AttributesSchema, &merged)
	props := merged["properties"].(map[string]any)
	if got.Name != "bd" || props["shelf"] == nil || props["isbn"] == nil || props["title"] == nil {
		t.Errorf("merged Comic: name %q, properties %v", got.Name, props)
	}
	if rep.FromVersion == nil || *rep.FromVersion != books.PackageVersion || rep.ToVersion != books.PackageVersion+1 {
		t.Errorf("versions: %v → %d", rep.FromVersion, rep.ToVersion)
	}
}

// Audit Q-047: a package that no longer merges after the install of another one was taken for a success.
func TestRefreshInstalledDomains_Conflict(t *testing.T) {
	st := freshStore(t, "colec_test_domains_conflict")
	if _, err := st.InstallDomains(ctx, "tv"); err != nil {
		t.Fatal(err)
	}
	// common waits for the album to add this relation; the instance has given its name to a type of its own.
	common, _ := domains.Get("common")
	i := slices.IndexFunc(common.RelationTypes, func(rt model.ExportRelationType) bool {
		return rt.ID == uuid.MustParse("c0000000-0000-0000-0000-000000000017")
	})
	if _, err := st.CreateRelationType(ctx, model.RelationTypeCreate{Name: common.RelationTypes[i].Name}); err != nil {
		t.Fatal(err)
	}
	music, _ := domains.Get("music")
	if rep, err := st.InstallDomain(ctx, music, false); err != nil || !rep.Applied {
		t.Fatalf("music: %v %+v", err, rep)
	}
	failed, err := st.RefreshInstalledDomains(ctx, "music")
	if err != nil || len(failed) != 1 || failed[0].Domain != "common" || failed[0].Applied || len(failed[0].Errors) != 1 {
		t.Fatalf("refresh: %v %+v", err, failed)
	}
	// The command line and the seeds stop on it.
	if _, err := st.InstallDomains(ctx, "music"); err == nil || !strings.Contains(err.Error(), "domain common: "+failed[0].Errors[0].Message) {
		t.Errorf("install-domain: %v", err)
	}
}

// An instance installed with books v2 (the shared types inside) updates to
// v3: common is installed first and takes over the types, unchanged.
func TestInstallDomain_TypesMovedToCommon(t *testing.T) {
	st := freshStore(t, "colec_test_domains_common")
	books, _ := domains.Get("books")
	common, _ := domains.Get("common")
	person := uuid.MustParse("b0000000-0000-0000-0000-000000000016")

	v2 := *books
	v2.PackageVersion, v2.Requires = 2, nil
	v2.ItemTypes = append(slices.Clone(books.ItemTypes), common.ItemTypes...)
	v2.ReviewTypes = append(slices.Clone(books.ReviewTypes), common.ReviewTypes...)
	if rep, err := st.InstallDomain(ctx, &v2, false); err != nil || !rep.Applied || len(rep.Required) != 0 {
		t.Fatalf("v2: %v %+v", err, rep)
	}
	// Change made on the instance to Person: kept by the move.
	pt, _ := st.GetItemType(ctx, person)
	name := "Personne"
	if _, err := st.UpdateItemType(ctx, pt.ID, model.ItemTypeUpdate{Name: &name}); err != nil {
		t.Fatal(err)
	}

	rep, err := st.InstallDomain(ctx, books, false)
	if err != nil || !rep.Applied || len(rep.Required) != 1 {
		t.Fatalf("v3: %v %+v", err, rep)
	}
	for _, e := range rep.Required[0].Entries {
		if e.ID == person && e.Outcome != model.DomainMerged && e.Outcome != model.DomainUnchanged {
			t.Errorf("Person moved: %+v", e)
		}
	}
	if got, _ := st.GetItemType(ctx, person); got.Name != "Personne" {
		t.Errorf("local name lost: %q", got.Name)
	}
	list, _ := st.ListDomains(ctx)
	for _, d := range list {
		switch d.ID {
		case "common":
			if d.Status != model.DomainUpToDate || !d.ModifiedLocally {
				t.Errorf("common: %+v", d)
			}
		case "books":
			if d.Status != model.DomainUpToDate || d.InstalledVersion == nil || *d.InstalledVersion != books.PackageVersion || !slices.Equal(d.Requires, []string{"common"}) {
				t.Errorf("books: %+v", d)
			}
		}
	}
}

// tv v1 (the DVD type and released_as inside, testdata/tv_v1.json) updates to v2:
// the video package is installed first and takes both over — DVD becomes
// VideoRelease, released_as opens to films — and the episodes of a DVD stay linked.
func TestInstallDomain_TVv1ToVideo(t *testing.T) {
	st := freshStore(t, "colec_test_domains_video")
	raw, err := os.ReadFile("testdata/tv_v1.json")
	if err != nil {
		t.Fatal(err)
	}
	v1, err := domains.Parse(raw)
	if err != nil || v1.PackageVersion != 1 {
		t.Fatalf("tv v1: %v", err)
	}
	if rep, err := st.InstallDomain(ctx, v1, false); err != nil || !rep.Applied {
		t.Fatalf("v1: %v %+v", err, rep)
	}
	dvd := uuid.MustParse("b0000000-0000-0000-0000-000000000005")
	tv, _ := domains.Get("tv")
	rep, err := st.InstallDomain(ctx, tv, false)
	if err != nil || !rep.Applied || len(rep.Required) != 2 || rep.Required[1].Domain != "video" {
		t.Fatalf("v2: %v %+v", err, rep)
	}
	got, err := st.GetItemType(ctx, dvd)
	if err != nil || got.Name != "VideoRelease" {
		t.Fatalf("DVD after the update: %v %+v", err, got)
	}
	var schema map[string]any
	_ = json.Unmarshal(got.AttributesSchema, &schema)
	props := schema["properties"].(map[string]any)
	if props["barcode"] == nil || props["disc_count"] == nil {
		t.Errorf("VideoRelease properties: %v", props)
	}
	rt, err := st.GetRelationType(ctx, uuid.MustParse("c0000000-0000-0000-0000-000000000004"))
	if err != nil || len(rt.SourceItemTypeIDs) != 2 {
		t.Errorf("released_as: %v %+v", err, rt)
	}
	if _, err := st.GetRelationType(ctx, uuid.MustParse("c0000000-0000-0000-0000-000000000005")); err != nil {
		t.Errorf("includes_episode: %v", err)
	}
	list, _ := st.ListDomains(ctx)
	for _, d := range list {
		if (d.ID == "tv" || d.ID == "video" || d.ID == "common") && d.Status != model.DomainUpToDate {
			t.Errorf("%s: %+v", d.ID, d)
		}
	}
}

// Fermer les avis sur un type ou supprimer un type d'avis reste acquis à la mise à jour du paquet.
func TestInstallDomain_ReviewTypes(t *testing.T) {
	st := freshStore(t, "colec_test_domain_reviews")
	books, err := domains.Get("books")
	if err != nil || books == nil {
		t.Fatal(err)
	}
	if _, err := st.InstallDomain(ctx, books, false); err != nil {
		t.Fatal(err)
	}
	comicType := uuid.MustParse("f1000000-0000-0000-0000-000000000001")
	novelType := uuid.MustParse("f1000000-0000-0000-0000-000000000002")
	manga := uuid.MustParse("b0000000-0000-0000-0000-000000000012")
	novel := uuid.MustParse("b0000000-0000-0000-0000-000000000018")
	saga := uuid.MustParse("b0000000-0000-0000-0000-000000000011")
	if got, _ := st.GetItemType(ctx, manga); got == nil || got.ReviewTypeID == nil || *got.ReviewTypeID != comicType {
		t.Fatalf("avis ouverts sur Manga : %+v", got)
	}

	closed := model.ItemTypeUpdate{ReviewTypeID: model.OptionalUUID{Set: true}}
	for _, id := range []uuid.UUID{manga, novel, saga} {
		if _, err := st.UpdateItemType(ctx, id, closed); err != nil {
			t.Fatal(err)
		}
	}
	if err := st.DeleteReviewType(ctx, novelType); err != nil {
		t.Fatal(err)
	}

	v2 := *books
	v2.PackageVersion = books.PackageVersion + 1
	rep, err := st.InstallDomain(ctx, &v2, false)
	if err != nil || !rep.Applied || len(rep.Errors) != 0 {
		t.Fatalf("mise à jour : %v %+v", err, rep)
	}
	if got, _ := st.GetItemType(ctx, manga); got.ReviewTypeID != nil {
		t.Errorf("avis fermés localement sur Manga : rouverts vers %s", got.ReviewTypeID)
	}
	if got, _ := st.GetItemType(ctx, novel); got.ReviewTypeID != nil {
		t.Errorf("Novel pointe vers un type supprimé : %s", got.ReviewTypeID)
	}
	if _, err := st.GetReviewType(ctx, novelType); err == nil {
		t.Error("type d'avis supprimé localement : réinstallé")
	}
	if _, err := st.GetReviewType(ctx, comicType); err != nil {
		t.Errorf("ComicReview : %v", err)
	}
}
