package handler

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/shinsaber/colec/internal/middleware"
	"github.com/shinsaber/colec/internal/model"
)

// allowedMimeTypes maps MIME types to file extensions.
var allowedMimeTypes = map[string]string{
	"image/jpeg": ".jpg",
	"image/png":  ".png",
	"image/gif":  ".gif",
	"image/webp": ".webp",
}

// UploadFile handles POST /api/v1/uploads (any authenticated account: covers,
// profile avatar, images of a proposal). Accepts a multipart file upload and
// saves it to the configured upload dir. Besides MAX_UPLOAD_SIZE, two guards
// keep a member from exhausting the server (audit S-001, S-004): an image whose
// header announces more than maxImagePixels is refused (400 image_too_large),
// and each account, admins excepted, has an hourly quota of files and bytes
// (429 upload_quota, UPLOAD_RATE_LIMIT / UPLOAD_RATE_BYTES) and a cumulated
// one (413 storage_quota, UPLOAD_STORAGE_QUOTA; Phase 8, lot 5), both checked
// before the form is read: a refused upload costs nothing.
func (h *Handler) UploadFile(w http.ResponseWriter, r *http.Request) {
	maxSize := h.Config.MaxUploadSize
	userID, quota := middleware.GetUserID(r.Context()), middleware.GetRole(r.Context()) != model.RoleAdmin
	var stored int64
	if quota {
		if ok, retry := h.uploads.allow(userID, h.Config.UploadRateLimit, h.Config.UploadRateBytes); !ok {
			seconds := int(retry.Seconds()) + 1
			w.Header().Set("Retry-After", strconv.Itoa(seconds))
			respondError(w, http.StatusTooManyRequests, "upload_quota",
				fmt.Sprintf("upload quota reached (%d files or %d MiB per hour), retry in %d s",
					h.Config.UploadRateLimit, h.Config.UploadRateBytes/(1<<20), seconds))
			return
		}
		var err error
		if stored, err = h.Store.UploadUsage(r.Context(), userID); err != nil {
			handleStoreError(w, r, err)
			return
		}
		if stored >= h.Config.UploadStorageQuota {
			h.refuseStorage(w)
			return
		}
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxSize)

	if err := r.ParseMultipartForm(maxSize); err != nil { //nolint:gosec // corps déjà borné par MaxBytesReader ci-dessus
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			respondError(w, http.StatusRequestEntityTooLarge, "payload_too_large",
				fmt.Sprintf("file too large (max %d MiB)", maxSize/(1<<20)))
			return
		}
		respondError(w, http.StatusBadRequest, "bad_request", "invalid multipart form")
		return
	}

	file, _, err := r.FormFile("file")
	if err != nil {
		respondError(w, http.StatusBadRequest, "bad_request", "missing 'file' field")
		return
	}
	defer func() { _ = file.Close() }()

	// Detect content type from file header (first 512 bytes)
	buf := make([]byte, 512)
	n, err := file.Read(buf)
	if err != nil && !errors.Is(err, io.EOF) {
		respondInternal(w, r, err, "cannot read file")
		return
	}
	contentType := http.DetectContentType(buf[:n])

	ext, ok := allowedMimeTypes[contentType]
	if !ok {
		respondError(w, http.StatusBadRequest, "bad_request",
			fmt.Sprintf("file type not allowed: %s (accepted: %s)",
				contentType, strings.Join(allowedExtensions(), ", ")))
		return
	}

	// Dimensions announced by the header: an image the thumbnail code would
	// refuse to decode is not worth storing. A header this package cannot
	// read is let through (the original is then served as is).
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		respondInternal(w, r, err, "internal error")
		return
	}
	if cfg, _, err := image.DecodeConfig(file); err == nil && imageTooLarge(cfg) {
		respondError(w, http.StatusBadRequest, "image_too_large",
			fmt.Sprintf("image larger than %d megapixels (%dx%d)", maxImagePixels/1_000_000, cfg.Width, cfg.Height))
		return
	}

	// Reset reader to beginning
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		respondInternal(w, r, err, "internal error")
		return
	}

	// Ensure upload directory exists
	if err := os.MkdirAll(h.Config.UploadDir, 0o750); err != nil {
		respondInternal(w, r, err, "cannot create upload directory")
		return
	}

	filename, written, reused, err := h.storeUpload(file, ext)
	if err != nil {
		respondInternal(w, r, err, "cannot save file")
		return
	}
	// A file already stored (same content) costs no byte: only a new one counts against the cumulated quota.
	if quota && !reused {
		if stored+written > h.Config.UploadStorageQuota {
			h.dropNewUpload(filename)
			h.refuseStorage(w)
			return
		}
		if err := h.Store.RecordUpload(r.Context(), userID, filename, written); err != nil {
			h.dropNewUpload(filename)
			handleStoreError(w, r, err)
			return
		}
	}
	if quota {
		h.uploads.add(userID, written)
	}
	h.trace(r, userID, model.TraceImage, model.TraceCreate, filename)
	respondJSON(w, http.StatusCreated, model.UploadResponse{
		URL:      "/api/v1/uploads/" + filename,
		Filename: filename,
		Size:     written, // octets réellement écrits (header.Size est déclaré par le client)
		Reused:   reused,
	})
}

func allowedExtensions() []string {
	exts := make([]string, 0, len(allowedMimeTypes))
	for mime := range allowedMimeTypes {
		exts = append(exts, mime)
	}
	return exts
}

// storeUpload writes the file under its content hash: <sha256 hex><ext>. An
// identical file already stored is reused (reused = true) and not rewritten.
// The content goes to a temporary file first (no whitelisted extension: never
// served nor purged), renamed once its hash is known.
func (h *Handler) storeUpload(src io.Reader, ext string) (filename string, written int64, reused bool, err error) {
	tmp, err := os.CreateTemp(h.Config.UploadDir, ".upload-*")
	if err != nil {
		return "", 0, false, err
	}
	defer func() {
		_ = tmp.Close()
		_ = os.Remove(tmp.Name()) // sans effet après le renommage
	}()
	hash := sha256.New()
	if written, err = io.Copy(io.MultiWriter(tmp, hash), src); err != nil {
		return "", 0, false, err
	}
	if err = tmp.Close(); err != nil {
		return "", 0, false, err
	}
	filename = hex.EncodeToString(hash.Sum(nil)) + ext
	dest := filepath.Join(h.Config.UploadDir, filename)
	if _, statErr := os.Stat(dest); statErr == nil {
		// Date rafraîchie : le délai de grâce de la purge repart (l'image va être référencée).
		now := time.Now()
		return filename, written, true, os.Chtimes(dest, now, now)
	}
	// Lecture publique (comme les fichiers créés par os.Create auparavant) : images servies à tous.
	if err = os.Chmod(tmp.Name(), 0o644); err != nil { //nolint:gosec // images publiques
		return "", 0, false, err
	}
	return filename, written, false, os.Rename(tmp.Name(), dest)
}

// refuseStorage answers an upload beyond the cumulated quota of the account (Phase 8, lot 5).
func (h *Handler) refuseStorage(w http.ResponseWriter) {
	respondError(w, http.StatusRequestEntityTooLarge, "storage_quota",
		fmt.Sprintf("storage quota reached (%d MiB per account)", h.Config.UploadStorageQuota/(1<<20)))
}

// dropNewUpload removes a file just written and refused: nobody else stored it (it was not reused).
func (h *Handler) dropNewUpload(filename string) {
	_ = os.Remove(filepath.Join(h.Config.UploadDir, filename))
}
