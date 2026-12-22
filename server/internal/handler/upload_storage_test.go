package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/png"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"github.com/google/uuid"
	"github.com/shinsaber/colec/internal/model"
	"github.com/shinsaber/colec/internal/testutil"
)

// Plafond cumulé de stockage par compte (Phase 8, lot 5 ; décision du 2026-11-21) : vérifié avant la lecture du
// formulaire ; un fichier nouveau qui le dépasse est retiré ; un fichier déjà stocké ne compte pas ; admins exemptés.
func TestUploadFile_StorageQuota(t *testing.T) {
	cfg := testutil.TestConfig()
	cfg.UploadDir = t.TempDir()
	cfg.UploadStorageQuota = 1000
	var usage int64
	var recorded []string
	mock := &testutil.MockStore{
		UploadUsageFn: func(_ context.Context, id uuid.UUID) (int64, error) {
			if id != testutil.UserID {
				t.Errorf("usage of %s", id)
			}
			return usage, nil
		},
		RecordUploadFn: func(_ context.Context, id uuid.UUID, name string, size, limit int64) (bool, error) {
			if usage+size > limit {
				return false, nil
			}
			recorded = append(recorded, name)
			usage += size
			return true, nil
		},
	}
	srv := testutil.NewTestServerFromHandler(testutil.NewTestHandlerWithConfig(mock, cfg))
	defer srv.Close()
	send := func(token string, shade uint8) (int, model.APIError, model.UploadResponse) {
		var buf bytes.Buffer
		writer := multipart.NewWriter(&buf)
		part, _ := writer.CreateFormFile("file", "test.png")
		img := image.NewRGBA(image.Rect(0, 0, 2, 2))
		img.Set(0, 0, color.Gray{Y: shade})
		_ = png.Encode(part, img)
		_ = writer.Close()
		req, _ := http.NewRequest("POST", srv.URL+"/api/v1/uploads", &buf)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		req.Header.Set("Authorization", "Bearer "+token)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var apiErr model.APIError
		var up model.UploadResponse
		raw := new(bytes.Buffer)
		_, _ = raw.ReadFrom(resp.Body)
		_ = json.Unmarshal(raw.Bytes(), &apiErr)
		_ = json.Unmarshal(raw.Bytes(), &up)
		return resp.StatusCode, apiErr, up
	}
	files := func() int {
		entries, _ := os.ReadDir(cfg.UploadDir)
		return len(entries)
	}

	status, _, first := send(testutil.UserToken(), 1)
	if status != http.StatusCreated || len(recorded) != 1 || recorded[0] != first.Filename {
		t.Fatalf("first upload: %d %v", status, recorded)
	}
	// Le même fichier, déjà stocké : rien ne s'ajoute au compte.
	if status, _, again := send(testutil.UserToken(), 1); status != http.StatusCreated || !again.Reused || len(recorded) != 1 {
		t.Errorf("reused upload: %d %+v %v", status, again, recorded)
	}
	// Un fichier nouveau qui dépasserait le plafond est refusé et retiré.
	usage = cfg.UploadStorageQuota - 10
	if status, apiErr, _ := send(testutil.UserToken(), 2); status != http.StatusRequestEntityTooLarge || apiErr.Error != "storage_quota" || files() != 1 {
		t.Errorf("over the quota: %d %+v, %d files", status, apiErr, files())
	}
	// Plafond atteint : refusé avant la lecture du formulaire.
	usage = cfg.UploadStorageQuota
	if status, apiErr, _ := send(testutil.UserToken(), 3); status != http.StatusRequestEntityTooLarge || apiErr.Error != "storage_quota" {
		t.Errorf("quota reached: %d %+v", status, apiErr)
	}
	// Les admins n'ont pas de plafond (leur compte n'est même pas lu).
	if status, _, _ := send(testutil.AdminToken(), 4); status != http.StatusCreated {
		t.Errorf("admin: %d", status)
	}
}

// Audit Q-030 : un envoi refusé n'efface pas un fichier qu'un autre envoi du même contenu vient de réutiliser. B
// stocke le fichier, puis échoue à l'enregistrer ; entre les deux, A envoie le même contenu et le réutilise : le
// fichier que la fiche de A va nommer doit rester.
func TestUploadFile_RefusedUploadKeepsAFileReusedMeanwhile(t *testing.T) {
	cfg := testutil.TestConfig()
	cfg.UploadDir = t.TempDir()
	bInRecord, release := make(chan struct{}), make(chan struct{})
	mock := &testutil.MockStore{
		RecordUploadFn: func(_ context.Context, id uuid.UUID, _ string, _, _ int64) (bool, error) {
			if id != testutil.ContributorID {
				t.Errorf("A reuses the file, it records nothing: %s", id)
				return true, nil
			}
			close(bInRecord)
			<-release
			return false, errors.New("database unreachable")
		},
	}
	srv := testutil.NewTestServerFromHandler(testutil.NewTestHandlerWithConfig(mock, cfg))
	defer srv.Close()
	send := func(token string) (int, model.UploadResponse) {
		var buf bytes.Buffer
		writer := multipart.NewWriter(&buf)
		part, _ := writer.CreateFormFile("file", "same.png")
		img := image.NewRGBA(image.Rect(0, 0, 2, 2))
		img.Set(1, 1, color.Gray{Y: 7})
		_ = png.Encode(part, img)
		_ = writer.Close()
		req, _ := http.NewRequest("POST", srv.URL+"/api/v1/uploads", &buf)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		req.Header.Set("Authorization", "Bearer "+token)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Error(err)
			return 0, model.UploadResponse{}
		}
		defer resp.Body.Close()
		var up model.UploadResponse
		_ = json.NewDecoder(resp.Body).Decode(&up)
		return resp.StatusCode, up
	}

	bDone := make(chan int)
	go func() {
		status, _ := send(testutil.ContributorToken())
		bDone <- status
	}()
	<-bInRecord
	status, a := send(testutil.UserToken())
	close(release)
	if bStatus := <-bDone; bStatus != http.StatusInternalServerError {
		t.Errorf("B: %d, want 500", bStatus)
	}
	if status != http.StatusCreated || a.Filename == "" {
		t.Fatalf("A: %d %+v", status, a)
	}
	if _, err := os.Stat(filepath.Join(cfg.UploadDir, a.Filename)); err != nil {
		t.Errorf("the file A reused is gone: %v", err)
	}
}
