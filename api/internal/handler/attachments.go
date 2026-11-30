package handler

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg" // registrasi decoder untuk image.DecodeConfig
	_ "image/png"
	"net/http"
	"os"
	"path"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"

	"github.com/dipa/project-hub/api/internal/middleware"
)

const (
	maxAttachmentBytes = 2 * 1024 * 1024  // foto (sudah dikecilkan di browser)
	maxPDFBytes        = 10 * 1024 * 1024 // PDF
	maxAttachmentsMom  = 20
	maxImageSide       = 12000 // tolak "bom dekompresi"
)

type Attachment struct {
	ID          string    `json:"id"`
	URL         string    `json:"url"`
	Filename    string    `json:"filename"`
	ContentType string    `json:"contentType"`
	SizeBytes   int       `json:"sizeBytes"`
	Width       *int      `json:"width"`
	Height      *int      `json:"height"`
	Caption     string    `json:"caption"`
	UploadedBy  string    `json:"uploadedBy"`
	CreatedAt   time.Time `json:"createdAt"`
	CanDelete   bool      `json:"canDelete"`
}

func (h *Handler) queryAttachments(c *fiber.Ctx, momID int64, canManage bool) ([]Attachment, error) {
	uid := middleware.UserID(c)
	rows, err := h.db.Query(c.UserContext(), `
		SELECT a.uid::text, a.filename, a.content_type, a.size_bytes, a.width, a.height, a.caption,
		       COALESCE(u.name, ''), a.created_at, a.uploaded_by = $2
		FROM mom_attachments a LEFT JOIN users u ON u.id = a.uploaded_by
		WHERE a.mom_id = $1 ORDER BY a.created_at, a.id`, momID, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Attachment{}
	for rows.Next() {
		var a Attachment
		var mine *bool
		if err := rows.Scan(&a.ID, &a.Filename, &a.ContentType, &a.SizeBytes, &a.Width, &a.Height, &a.Caption,
			&a.UploadedBy, &a.CreatedAt, &mine); err != nil {
			return nil, err
		}
		a.URL = "/api/v1/attachments/" + a.ID
		a.CanDelete = canManage || (mine != nil && *mine)
		out = append(out, a)
	}
	return out, rows.Err()
}

// GET /moms/:id/attachments — siapa pun yang boleh membuka MoM.
func (h *Handler) ListAttachments(c *fiber.Ctx) error {
	momID, err := h.momIDParam(c)
	if err != nil {
		return err
	}
	ref, err := h.loadMom(c, momID)
	if err != nil {
		return err
	}
	list, err := h.queryAttachments(c, momID, ref.access.CanManage())
	if err != nil {
		return err
	}
	return c.JSON(fiber.Map{"attachments": list})
}

// cleanFilename: nama file aman untuk ditampilkan & Content-Disposition.
func cleanFilename(name, contentType string) string {
	name = path.Base(strings.ReplaceAll(strings.TrimSpace(name), "\\", "/"))
	var b strings.Builder
	for _, r := range name {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || strings.ContainsRune(" ._-()", r) {
			b.WriteRune(r)
		}
	}
	out := strings.TrimSpace(b.String())
	if out == "" || out == "." {
		out = "file"
	}
	if r := []rune(out); len(r) > 120 {
		out = string(r[:120])
	}
	ext := fileExt[contentType]
	if !strings.HasSuffix(strings.ToLower(out), ext) && !(ext == ".jpg" && strings.HasSuffix(strings.ToLower(out), ".jpeg")) {
		out = strings.TrimSuffix(out, path.Ext(out)) + ext
	}
	return out
}

// POST /moms/:id/attachments — multipart field "file" (+ "caption" opsional).
// PM proyek/Admin, atau anggota proyek (kontributor) pada MoM yang boleh mereka buka.
func (h *Handler) UploadAttachment(c *fiber.Ctx) error {
	momID, err := h.momIDParam(c)
	if err != nil {
		return err
	}
	ref, err := h.loadMom(c, momID)
	if err != nil {
		return err
	}
	if !ref.access.CanContribute() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya anggota proyek yang bisa mengunggah file")
	}

	fh, err := c.FormFile("file")
	if err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Pilih file foto atau PDF")
	}
	if fh.Size > maxPDFBytes {
		return fiber.NewError(fiber.StatusRequestEntityTooLarge, "Ukuran file maksimal 10MB")
	}
	f, err := fh.Open()
	if err != nil {
		return err
	}
	defer f.Close()
	buf := new(bytes.Buffer)
	if _, err := buf.ReadFrom(http.MaxBytesReader(nil, f, maxPDFBytes+1)); err != nil {
		return fiber.NewError(fiber.StatusRequestEntityTooLarge, "Ukuran file maksimal 10MB")
	}
	data := buf.Bytes()
	if len(data) == 0 {
		return fiber.NewError(fiber.StatusBadRequest, "File kosong")
	}

	// Jenis dicek dari isi file, bukan nama/header.
	ct := http.DetectContentType(data)
	var width, height *int
	switch ct {
	case "application/pdf":
		if !bytes.HasPrefix(data, []byte("%PDF-")) {
			return fiber.NewError(fiber.StatusUnsupportedMediaType, "File PDF tidak valid")
		}
	case "image/png", "image/jpeg":
		// WebP/HEIC dari HP dikonversi ke JPEG di browser sebelum diunggah.
		if len(data) > maxAttachmentBytes {
			return fiber.NewError(fiber.StatusRequestEntityTooLarge, "Ukuran foto maksimal 2MB")
		}
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil {
			return fiber.NewError(fiber.StatusUnsupportedMediaType, "File foto rusak atau tidak bisa dibaca")
		}
		if cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > maxImageSide || cfg.Height > maxImageSide {
			return fiber.NewError(fiber.StatusBadRequest, "Dimensi foto terlalu besar")
		}
		width, height = &cfg.Width, &cfg.Height
	default:
		return fiber.NewError(fiber.StatusUnsupportedMediaType, "File harus foto (PNG/JPG) atau PDF")
	}

	caption := strings.TrimSpace(c.FormValue("caption"))
	if r := []rune(caption); len(r) > 200 {
		caption = string(r[:200])
	}

	rel, err := h.writeUpload(data, ct)
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		// Kunci baris MoM supaya batas 20 foto tidak tembus oleh unggahan bersamaan.
		if _, err := tx.Exec(ctx, `SELECT 1 FROM moms WHERE id = $1 FOR UPDATE`, momID); err != nil {
			return err
		}
		var n int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM mom_attachments WHERE mom_id = $1`, momID).Scan(&n); err != nil {
			return err
		}
		if n >= maxAttachmentsMom {
			return fiber.NewError(fiber.StatusConflict, fmt.Sprintf("Maksimal %d file per MoM", maxAttachmentsMom))
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO mom_attachments (mom_id, project_id, filename, content_type, size_bytes, width, height, caption, storage_path, uploaded_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
			momID, ref.projectID, cleanFilename(fh.Filename, ct), ct, len(data), width, height, caption, rel,
			middleware.UserID(c))
		return err
	})
	if err != nil {
		h.removeUpload(rel) // DB gagal: jangan tinggalkan file yatim
		return err
	}
	list, err := h.queryAttachments(c, momID, ref.access.CanManage())
	if err != nil {
		return err
	}
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{"attachments": list})
}

type attachmentRef struct {
	id       int64
	momID    int64
	mine     bool
	filename string
	ct       string
}

func (h *Handler) loadAttachment(c *fiber.Ctx) (attachmentRef, momRef, error) {
	var a attachmentRef
	var ref momRef
	uid := c.Params("id")
	if !isUUID(uid) {
		return a, ref, fiber.NewError(fiber.StatusNotFound, "File tidak ditemukan")
	}
	err := h.db.QueryRow(c.UserContext(), `
		SELECT id, mom_id, COALESCE(uploaded_by = $2, false), filename, content_type
		FROM mom_attachments WHERE uid = $1`, uid, middleware.UserID(c)).Scan(&a.id, &a.momID, &a.mine, &a.filename, &a.ct)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, ref, fiber.NewError(fiber.StatusNotFound, "Foto tidak ditemukan")
	}
	if err != nil {
		return a, ref, err
	}
	// Akses ikut MoM-nya: staf tidak bisa membuka foto dari MoM yang belum terbit.
	ref, err = h.loadMom(c, a.momID)
	if err != nil {
		return a, ref, fiber.NewError(fiber.StatusNotFound, "Foto tidak ditemukan")
	}
	return a, ref, nil
}

// GET /attachments/:id — gambar asli. ?download=1 untuk unduh.
func (h *Handler) GetAttachment(c *fiber.Ctx) error {
	a, _, err := h.loadAttachment(c)
	if err != nil {
		return err
	}
	var data []byte
	var rel *string
	if err := h.db.QueryRow(c.UserContext(), `SELECT data, storage_path FROM mom_attachments WHERE id = $1`, a.id).Scan(&data, &rel); err != nil {
		return err
	}
	if rel != nil {
		abs, err := h.uploadPath(*rel)
		if err != nil {
			return err
		}
		if data, err = os.ReadFile(abs); err != nil {
			if errors.Is(err, os.ErrNotExist) {
				return fiber.NewError(fiber.StatusNotFound, "File tidak ditemukan di server")
			}
			return err
		}
	}
	disp := "inline"
	if c.Query("download") == "1" {
		disp = "attachment"
	}
	c.Set(fiber.HeaderContentType, a.ct)
	c.Set(fiber.HeaderContentLength, strconv.Itoa(len(data)))
	c.Set(fiber.HeaderContentDisposition, fmt.Sprintf(`%s; filename="%s"`, disp, a.filename))
	c.Set("X-Content-Type-Options", "nosniff")
	// Gambar dibuka langsung di tab: tidak boleh menjalankan apa pun. PDF tidak diberi sandbox
	// karena viewer PDF Chrome menolak dokumen ber-CSP sandbox; viewer-nya sudah terisolasi.
	if a.ct != "application/pdf" {
		c.Set("Content-Security-Policy", "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'")
	}
	// Konten tidak pernah berubah untuk uid yang sama; private karena butuh login.
	c.Set(fiber.HeaderCacheControl, "private, max-age=31536000, immutable")
	return c.Send(data)
}

// DELETE /attachments/:id — PM proyek/Admin, atau yang mengunggah.
func (h *Handler) DeleteAttachment(c *fiber.Ctx) error {
	a, ref, err := h.loadAttachment(c)
	if err != nil {
		return err
	}
	if !ref.access.CanManage() && !(a.mine && ref.access.CanContribute()) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau yang mengunggah file ini yang bisa menghapusnya")
	}
	var rel *string
	if err := h.db.QueryRow(c.UserContext(), `DELETE FROM mom_attachments WHERE id = $1 RETURNING storage_path`, a.id).Scan(&rel); err != nil {
		return err
	}
	if rel != nil {
		h.removeUpload(*rel)
	}
	list, err := h.queryAttachments(c, a.momID, ref.access.CanManage())
	if err != nil {
		return err
	}
	return c.JSON(fiber.Map{"attachments": list})
}
