package handler

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// Penyimpanan file lampiran di disk: {UPLOAD_DIR}/moms/{YYYY}/{MM}/{acak}.{ext}.
// Nama file di disk acak (bukan nama asli) supaya tidak bisa ditebak dan aman dari path traversal.
// Di DB disimpan path relatif terhadap UPLOAD_DIR.

var fileExt = map[string]string{"image/png": ".png", "image/jpeg": ".jpg", "application/pdf": ".pdf"}

func (h *Handler) uploadRoot() string { return h.cfg.UploadDir }

// writeUpload menulis data ke file baru dan mengembalikan path relatifnya.
func (h *Handler) writeUpload(data []byte, contentType string) (string, error) {
	var rnd [16]byte
	if _, err := rand.Read(rnd[:]); err != nil {
		return "", err
	}
	now := time.Now()
	rel := filepath.ToSlash(filepath.Join("moms", now.Format("2006"), now.Format("01"), hex.EncodeToString(rnd[:])+fileExt[contentType]))
	abs := filepath.Join(h.uploadRoot(), filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(abs), 0o750); err != nil {
		return "", err
	}
	// O_EXCL: tidak pernah menimpa file yang sudah ada.
	f, err := os.OpenFile(abs, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o640)
	if err != nil {
		return "", err
	}
	if _, err := f.Write(data); err != nil {
		f.Close()
		os.Remove(abs)
		return "", err
	}
	if err := f.Close(); err != nil {
		os.Remove(abs)
		return "", err
	}
	return rel, nil
}

// uploadPath mengubah path relatif dari DB jadi path absolut, menolak yang keluar dari UPLOAD_DIR.
func (h *Handler) uploadPath(rel string) (string, error) {
	root, err := filepath.Abs(h.uploadRoot())
	if err != nil {
		return "", err
	}
	abs := filepath.Join(root, filepath.FromSlash(rel))
	if !strings.HasPrefix(abs, root+string(filepath.Separator)) {
		return "", errors.New("path lampiran tidak valid")
	}
	return abs, nil
}

func (h *Handler) removeUpload(rel string) {
	if rel == "" {
		return
	}
	if abs, err := h.uploadPath(rel); err == nil {
		if err := os.Remove(abs); err != nil && !errors.Is(err, os.ErrNotExist) {
			log.Printf("hapus file %s: %v", rel, err)
		}
	}
}

// MigrateAttachmentsToDisk memindahkan lampiran lama (BYTEA) ke disk. Aman dijalankan berulang.
func (h *Handler) MigrateAttachmentsToDisk(ctx context.Context) error {
	if err := os.MkdirAll(h.uploadRoot(), 0o750); err != nil {
		return fmt.Errorf("UPLOAD_DIR %q: %w", h.uploadRoot(), err)
	}
	moved := 0
	for {
		var id int64
		var ct string
		var data []byte
		err := h.db.QueryRow(ctx, `
			SELECT id, content_type, data FROM mom_attachments
			WHERE storage_path IS NULL AND data IS NOT NULL ORDER BY id LIMIT 1`).Scan(&id, &ct, &data)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				break
			}
			return err
		}
		rel, err := h.writeUpload(data, ct)
		if err != nil {
			return err
		}
		if _, err := h.db.Exec(ctx, `UPDATE mom_attachments SET storage_path = $2, data = NULL WHERE id = $1`, id, rel); err != nil {
			h.removeUpload(rel)
			return err
		}
		moved++
	}
	if moved > 0 {
		log.Printf("%d lampiran dipindah dari database ke %s", moved, h.uploadRoot())
	}
	return nil
}
