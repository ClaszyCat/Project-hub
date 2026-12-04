package handler

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"

	"github.com/dipa/project-hub/api/internal/middleware"
)

// Alur review:
//   suggested (dari AI) --Setujui/Edit--> approved --Terbitkan--> verified
//                       --Tolak-------> rejected
// Item manual dari PM langsung approved. Status verified HANYA lewat Terbitkan,
// jadi AI tidak pernah memverifikasi sendiri.

type itemPatch struct {
	Status       *string `json:"status"` // suggested | approved | rejected
	Title        *string `json:"title"`
	Reason       *string `json:"reason"`
	URL          *string `json:"url"`
	SupersedesID *string `json:"supersedesId"`
	// ClearSupersedes: hapus tautan "menggantikan" (JSON null tidak bisa dibedakan dari "tidak dikirim").
	ClearSupersedes bool `json:"clearSupersedes"`
	// Hanya task saran AI: PIC (UUID anggota, atau nama tamu kalau assigneeId kosong) dan tenggat.
	AssigneeID   *string `json:"assigneeId"`
	AssigneeName *string `json:"assigneeName"`
	DueDate      *string `json:"dueDate"` // "YYYY-MM-DD", "" = hapus tenggat
}

// PATCH /mom-items/:id — PM proyek/Admin.
func (h *Handler) PatchMomItem(c *fiber.Ctx) error {
	itemID, err := h.paramID(c, "id", entItem)
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	var momID, projectID int64
	var itemType, status, source string
	err = h.db.QueryRow(ctx, `SELECT mom_id, project_id, type, status, source FROM mom_items WHERE id = $1`, itemID).
		Scan(&momID, &projectID, &itemType, &status, &source)
	if errors.Is(err, pgx.ErrNoRows) {
		return fiber.NewError(fiber.StatusNotFound, "Item tidak ditemukan")
	}
	if err != nil {
		return err
	}
	ref, err := h.loadMom(c, momID)
	if err != nil {
		return err
	}
	if !ref.access.CanManage() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau Admin yang bisa mereview item")
	}
	// Task saran AI boleh disetujui/ditolak di sini; action item dari Scope of Work diubah lewat form MoM.
	if itemType == "action" && source != "ai" {
		return fiber.NewError(fiber.StatusBadRequest, "Action item diubah lewat Scope of Work di MoM")
	}
	if status == "verified" {
		return fiber.NewError(fiber.StatusConflict, "Item sudah terverifikasi dan tidak bisa diubah")
	}

	var in itemPatch
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	if in.Status != nil && *in.Status != "suggested" && *in.Status != "approved" && *in.Status != "rejected" {
		return fiber.NewError(fiber.StatusBadRequest, "Status harus suggested, approved, atau rejected")
	}
	if in.Title != nil {
		*in.Title = strings.TrimSpace(*in.Title)
		if *in.Title == "" {
			return fiber.NewError(fiber.StatusBadRequest, "Judul item wajib diisi")
		}
	}
	if in.Reason != nil {
		*in.Reason = strings.TrimSpace(*in.Reason)
	}
	if in.URL != nil {
		*in.URL = strings.TrimSpace(*in.URL)
		if itemType == "reference" && !isHTTPURL(*in.URL) {
			return fiber.NewError(fiber.StatusBadRequest, "Link harus diawali http:// atau https://")
		}
	}
	var supersedes *int64
	if in.SupersedesID != nil {
		oldID, err := h.checkSupersedes(ctx, *in.SupersedesID, projectID, momID)
		if err != nil {
			return err
		}
		supersedes = &oldID
	}

	// PIC & tenggat task: hanya diubah kalau dikirim.
	setPIC := itemType == "action" && (in.AssigneeID != nil || in.AssigneeName != nil)
	var picID *int64
	var picName *string
	if setPIC {
		if in.AssigneeID != nil && *in.AssigneeID != "" {
			id, err := h.lookupID(ctx, entUser, *in.AssigneeID)
			if err != nil {
				return err
			}
			picID = &id
		} else if in.AssigneeName != nil {
			n := strings.Join(strings.Fields(*in.AssigneeName), " ")
			if r := []rune(n); len(r) > 80 {
				n = string(r[:80])
			}
			if n != "" {
				picName = &n
			}
		}
	}
	setDue := itemType == "action" && in.DueDate != nil
	var due *string
	if setDue && *in.DueDate != "" {
		if _, err := time.Parse("2006-01-02", *in.DueDate); err != nil {
			return fiber.NewError(fiber.StatusBadRequest, "Tenggat tidak valid")
		}
		due = in.DueDate
	}

	if _, err := h.db.Exec(ctx, `
		UPDATE mom_items SET
		  status        = COALESCE($2, status),
		  title         = COALESCE($3, title),
		  reason        = CASE WHEN $4::text IS NULL THEN reason ELSE NULLIF($4, '') END,
		  url           = COALESCE($5, url),
		  supersedes_id = CASE WHEN $7 THEN NULL ELSE COALESCE($6, supersedes_id) END,
		  assignee_id   = CASE WHEN $8 THEN $9 ELSE assignee_id END,
		  assignee_name = CASE WHEN $8 THEN $10 ELSE assignee_name END,
		  due_date      = CASE WHEN $11 THEN $12::date ELSE due_date END
		WHERE id = $1`,
		itemID, in.Status, in.Title, in.Reason, in.URL, supersedes, in.ClearSupersedes,
		setPIC, picID, picName, setDue, due); err != nil {
		return err
	}
	return h.respondAnalysis(c, momID)
}

type newItem struct {
	Type         string  `json:"type"` // decision | reference
	Title        string  `json:"title"`
	Reason       string  `json:"reason"`
	URL          string  `json:"url"`
	SupersedesID *string `json:"supersedesId"`
}

// POST /moms/:id/items — PM menambah keputusan/referensi manual (langsung approved).
func (h *Handler) CreateMomItem(c *fiber.Ctx) error {
	momID, err := h.momIDParam(c)
	if err != nil {
		return err
	}
	ref, err := h.loadMom(c, momID)
	if err != nil {
		return err
	}
	if !ref.access.CanManage() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau Admin yang bisa menambah item")
	}
	var in newItem
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	in.Title = strings.TrimSpace(in.Title)
	in.Reason = strings.TrimSpace(in.Reason)
	in.URL = strings.TrimSpace(in.URL)
	switch in.Type {
	case "decision":
		if in.Title == "" {
			return fiber.NewError(fiber.StatusBadRequest, "Isi keputusan wajib diisi")
		}
		in.URL = ""
	case "reference":
		if !isHTTPURL(in.URL) {
			return fiber.NewError(fiber.StatusBadRequest, "Link harus diawali http:// atau https://")
		}
		if in.Title == "" {
			in.Title = in.URL
		}
		in.Reason, in.SupersedesID = "", nil
	default:
		return fiber.NewError(fiber.StatusBadRequest, "Jenis item harus decision atau reference")
	}
	ctx := c.UserContext()
	var supersedes *int64
	if in.SupersedesID != nil {
		oldID, err := h.checkSupersedes(ctx, *in.SupersedesID, ref.projectID, momID)
		if err != nil {
			return err
		}
		supersedes = &oldID
	}
	if _, err := h.db.Exec(ctx, `
		INSERT INTO mom_items (mom_id, mom_version_id, project_id, type, title, reason, url, supersedes_id, status, source)
		SELECT m.id, v.id, m.project_id, $2, $3, NULLIF($4, ''), NULLIF($5, ''), $6, 'approved', 'manual'
		FROM moms m JOIN mom_versions v ON v.mom_id = m.id AND v.version = m.current_version
		WHERE m.id = $1`,
		momID, in.Type, in.Title, in.Reason, in.URL, supersedes); err != nil {
		return err
	}
	return h.respondAnalysis(c, momID)
}

// POST /moms/:id/publish — approved -> verified, Scope of Work -> action item, MoM -> published.
func (h *Handler) PublishMom(c *fiber.Ctx) error {
	momID, err := h.momIDParam(c)
	if err != nil {
		return err
	}
	ref, err := h.loadMom(c, momID)
	if err != nil {
		return err
	}
	if !ref.access.CanManage() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau Admin yang bisa menerbitkan MoM")
	}

	ctx := c.UserContext()
	uid := middleware.UserID(c)
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM moms WHERE id = $1 FOR UPDATE`, momID); err != nil {
			return err
		}
		// Saran AI yang tidak dicentang dianggap ditolak saat Simpan (tidak perlu review satu per satu).
		if _, err := tx.Exec(ctx, `
			UPDATE mom_items SET status = 'rejected' WHERE mom_id = $1 AND source = 'ai' AND status = 'suggested'`, momID); err != nil {
			return err
		}
		// Saran task AI sudah dipindah ke Scope of Work oleh form; action item dibuat dari Scope of Work
		// (syncSowItems), jadi item saran task tidak ikut diverifikasi.
		if _, err := tx.Exec(ctx, `
			UPDATE mom_items SET status = 'rejected' WHERE mom_id = $1 AND type = 'action' AND source = 'ai' AND status = 'approved'`, momID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			UPDATE mom_items SET status = 'verified', verified_by = $2, verified_at = now()
			WHERE mom_id = $1 AND status = 'approved' AND type IN ('decision', 'reference', 'note')`, momID, uid); err != nil {
			return err
		}
		if err := syncSowItems(ctx, tx, momID, uid); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			UPDATE moms SET status = 'published', published_by = $2, published_at = now(), updated_at = now()
			WHERE id = $1`, momID, uid)
		return err
	})
	if err != nil {
		return err
	}
	return h.respondAnalysis(c, momID)
}

// syncSowItems menyamakan action item (source='sow') dengan Scope of Work versi terbaru.
// Baris yang sama (PIC + task) dipertahankan supaya centang "selesai" tidak hilang.
func syncSowItems(ctx context.Context, tx pgx.Tx, momID, uid int64) error {
	// 1. Hapus action item yang barisnya sudah tidak ada di SoW.
	if _, err := tx.Exec(ctx, `
		DELETE FROM mom_items i
		USING moms m JOIN mom_versions v ON v.mom_id = m.id AND v.version = m.current_version
		WHERE m.id = $1 AND i.mom_id = m.id AND i.source = 'sow'
		  AND NOT EXISTS (
		    SELECT 1 FROM jsonb_array_elements(v.scope_of_work) e
		    WHERE (e->>'assigneeId')::bigint IS NOT DISTINCT FROM i.assignee_id
		      AND COALESCE(e->>'assigneeName', '') = COALESCE(i.assignee_name, '') AND e->>'task' = i.title)`, momID); err != nil {
		return err
	}
	// 2. Perbarui tenggat & versi untuk baris yang masih ada.
	if _, err := tx.Exec(ctx, `
		UPDATE mom_items i SET due_date = (e->>'dueDate')::date, mom_version_id = v.id
		FROM moms m
		JOIN mom_versions v ON v.mom_id = m.id AND v.version = m.current_version
		CROSS JOIN LATERAL jsonb_array_elements(v.scope_of_work) e
		WHERE m.id = $1 AND i.mom_id = m.id AND i.source = 'sow'
		  AND (e->>'assigneeId')::bigint IS NOT DISTINCT FROM i.assignee_id
		      AND COALESCE(e->>'assigneeName', '') = COALESCE(i.assignee_name, '') AND e->>'task' = i.title`, momID); err != nil {
		return err
	}
	// 3. Tambah baris baru. Ditulis PM sendiri, jadi langsung verified.
	_, err := tx.Exec(ctx, `
		INSERT INTO mom_items (mom_id, mom_version_id, project_id, type, title, assignee_id, assignee_name, due_date,
		                       status, source, verified_by, verified_at)
		SELECT DISTINCT ON ((e->>'assigneeId')::bigint, COALESCE(e->>'assigneeName', ''), e->>'task')
		       m.id, v.id, m.project_id, 'action', e->>'task', (e->>'assigneeId')::bigint,
		       NULLIF(e->>'assigneeName', ''), (e->>'dueDate')::date,
		       'verified', 'sow', $2, now()
		FROM moms m
		JOIN mom_versions v ON v.mom_id = m.id AND v.version = m.current_version
		CROSS JOIN LATERAL jsonb_array_elements(v.scope_of_work) e
		WHERE m.id = $1
		  AND NOT EXISTS (
		    SELECT 1 FROM mom_items i WHERE i.mom_id = m.id AND i.source = 'sow'
		      AND (e->>'assigneeId')::bigint IS NOT DISTINCT FROM i.assignee_id
		      AND COALESCE(e->>'assigneeName', '') = COALESCE(i.assignee_name, '') AND e->>'task' = i.title)`, momID, uid)
	return err
}

// checkSupersedes: keputusan yang digantikan (UUID) harus keputusan terverifikasi di proyek yang sama,
// dari MoM lain. Mengembalikan id integer-nya.
func (h *Handler) checkSupersedes(ctx context.Context, oldUID string, projectID, momID int64) (int64, error) {
	bad := fiber.NewError(fiber.StatusBadRequest, "Keputusan yang digantikan tidak valid")
	if !isUUID(oldUID) {
		return 0, bad
	}
	var oldID int64
	err := h.db.QueryRow(ctx, `
		SELECT id FROM mom_items WHERE uid = $1 AND project_id = $2 AND mom_id <> $3
		  AND type = 'decision' AND status = 'verified'`,
		oldUID, projectID, momID).Scan(&oldID)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, bad
	}
	return oldID, err
}

func (h *Handler) respondAnalysis(c *fiber.Ctx, momID int64) error {
	a, err := h.queryAnalysis(c.UserContext(), momID)
	if err != nil {
		return err
	}
	return c.JSON(a)
}
