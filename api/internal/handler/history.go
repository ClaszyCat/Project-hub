package handler

import (
	"errors"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"
	"unicode"

	"github.com/dipa/project-hub/api/internal/middleware"
)

type HistoryDecision struct {
	Decision
	SupersedesID      *string    `json:"supersedesId"`
	SupersedesTitle   *string    `json:"supersedesTitle"`
	SupersededByID    *string    `json:"supersededById"`
	SupersededByTitle *string    `json:"supersededByTitle"`
	SupersededAt      *time.Time `json:"supersededAt"`
}

// GET /projects/:id/decisions — semua keputusan terverifikasi, terbaru dulu.
// Keputusan yang sudah digantikan tetap tampil (dicoret di UI).
func (h *Handler) ListDecisions(c *fiber.Ctx) error {
	id, err := h.projectIDParam(c)
	if err != nil {
		return err
	}
	if _, err := h.loadAccess(c, id); err != nil {
		return err
	}
	rows, err := h.db.Query(c.UserContext(), `
		SELECT i.uid::text, i.title, COALESCE(i.reason, ''), i.verified_at, COALESCE(u.name, ''), mo.uid::text, mo.title,
		       old.uid::text, old.title, n.uid::text, n.title, n.verified_at
		FROM mom_items i
		JOIN moms mo ON mo.id = i.mom_id
		LEFT JOIN users u ON u.id = i.verified_by
		LEFT JOIN mom_items old ON old.id = i.supersedes_id
		LEFT JOIN LATERAL (
			SELECT x.uid, x.title, x.verified_at FROM mom_items x
			WHERE x.supersedes_id = i.id AND x.status = 'verified'
			ORDER BY x.verified_at DESC LIMIT 1
		) n ON true
		WHERE i.project_id = $1 AND i.type = 'decision' AND i.status = 'verified'
		ORDER BY i.verified_at DESC NULLS LAST, i.id DESC`, id)
	if err != nil {
		return err
	}
	defer rows.Close()
	out := []HistoryDecision{}
	for rows.Next() {
		var d HistoryDecision
		if err := rows.Scan(&d.ID, &d.Title, &d.Reason, &d.VerifiedAt, &d.VerifiedBy, &d.MomID, &d.MomTitle,
			&d.SupersedesID, &d.SupersedesTitle, &d.SupersededByID, &d.SupersededByTitle, &d.SupersededAt); err != nil {
			return err
		}
		out = append(out, d)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"decisions": out})
}

type SearchHit struct {
	Kind       string     `json:"kind"` // decision | action | mom
	ID         string     `json:"id"`   // item id, atau mom id untuk kind=mom
	Title      string     `json:"title"`
	Snippet    string     `json:"snippet"` // potongan teks; kata yang cocok diapit [[ ]]
	MomID      string     `json:"momId"`
	MomTitle   string     `json:"momTitle"`
	Date       *time.Time `json:"date"`
	Superseded bool       `json:"superseded"`
}

// GET /projects/:id/search?q= — full-text search (tsvector 'simple') di keputusan, action item,
// dan isi MoM (note + transkrip versi terbaru). Hanya data yang sudah terverifikasi/terbit,
// kecuali PM/Admin yang juga melihat MoM draft.
func (h *Handler) SearchProject(c *fiber.Ctx) error {
	id, err := h.projectIDParam(c)
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, id)
	if err != nil {
		return err
	}
	q := strings.TrimSpace(c.Query("q"))
	if q == "" {
		return c.JSON(fiber.Map{"hits": []SearchHit{}})
	}
	if len([]rune(q)) > 200 {
		return fiber.NewError(fiber.StatusBadRequest, "Kata kunci terlalu panjang")
	}

	tsq := prefixQuery(q)
	if tsq == "" {
		return c.JSON(fiber.Map{"hits": []SearchHit{}})
	}
	rows, err := h.db.Query(c.UserContext(), `
		WITH q AS (SELECT to_tsquery('simple', $2) AS tsq),
		opts AS (SELECT 'StartSel=[[, StopSel=]], MaxWords=30, MinWords=12, ShortWord=2, MaxFragments=1' AS o)
		SELECT * FROM (
			SELECT CASE WHEN i.type = 'decision' THEN 'decision' ELSE 'action' END, i.uid::text, i.title,
			       ts_headline('simple', COALESCE(NULLIF(i.reason, ''), i.title), q.tsq, opts.o),
			       mo.uid::text, mo.title, i.verified_at,
			       EXISTS (SELECT 1 FROM mom_items n WHERE n.supersedes_id = i.id AND n.status = 'verified'),
			       ts_rank(i.search_tsv, q.tsq) * CASE WHEN i.type = 'decision' THEN 2 ELSE 1 END
			FROM mom_items i JOIN moms mo ON mo.id = i.mom_id, q, opts
			WHERE i.project_id = $1 AND i.status = 'verified' AND i.type IN ('decision', 'action')
			  AND i.search_tsv @@ q.tsq
			UNION ALL
			SELECT 'mom', mo.uid::text, mo.title,
			       ts_headline('simple', v.note || ' ' || v.transcript, q.tsq, opts.o),
			       mo.uid::text, mo.title, mo.meeting_date::timestamptz, false,
			       ts_rank(v.search_tsv, q.tsq)
			FROM moms mo
			JOIN mom_versions v ON v.mom_id = mo.id AND v.version = mo.current_version, q, opts
			WHERE mo.project_id = $1 AND ($3 OR mo.status = 'published')
			  AND (v.search_tsv @@ q.tsq OR to_tsvector('simple', mo.title) @@ q.tsq)
		) r
		ORDER BY 9 DESC, 7 DESC NULLS LAST
		LIMIT 50`, id, tsq, access.CanManage())
	if err != nil {
		return err
	}
	defer rows.Close()
	hits := []SearchHit{}
	for rows.Next() {
		var s SearchHit
		var rank float32
		if err := rows.Scan(&s.Kind, &s.ID, &s.Title, &s.Snippet, &s.MomID, &s.MomTitle, &s.Date, &s.Superseded, &rank); err != nil {
			return err
		}
		hits = append(hits, s)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"hits": hits})
}

// prefixQuery: "warna aks" -> "warna:* & aks:*". Hanya huruf/angka yang dipakai, jadi input
// bebas tidak pernah membuat error sintaks tsquery. Setiap kata dicocokkan sebagai awalan.
func prefixQuery(q string) string {
	words := strings.FieldsFunc(strings.ToLower(q), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
	if len(words) > 8 {
		words = words[:8]
	}
	for i, w := range words {
		words[i] = w + ":*"
	}
	return strings.Join(words, " & ")
}

type ActionItem struct {
	ID         string     `json:"id"`
	Title      string     `json:"title"`
	AssigneeID *string    `json:"assigneeId"`
	Assignee   string     `json:"assignee"`
	DueDate    *string    `json:"dueDate"`
	IsDone     bool       `json:"isDone"`
	DoneBy     *string    `json:"doneBy"`
	DoneAt     *time.Time `json:"doneAt"`
	MomID      string     `json:"momId"`
	MomTitle   string     `json:"momTitle"`
	CanToggle  bool       `json:"canToggle"`
}

// GET /projects/:id/actions?done=all — action item dari MoM terbit. Default: yang belum selesai
// + yang selesai dalam 7 hari terakhir (supaya centang tidak langsung hilang).
func (h *Handler) ListActions(c *fiber.Ctx) error {
	id, err := h.projectIDParam(c)
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, id)
	if err != nil {
		return err
	}
	all := c.Query("done") == "all"
	rows, err := h.db.Query(c.UserContext(), `
		SELECT i.uid::text, i.title, i.assignee_id, u.uid::text, COALESCE(u.name, ''), to_char(i.due_date, 'YYYY-MM-DD'),
		       i.is_done, du.name, i.done_at, mo.uid::text, mo.title
		FROM mom_items i
		JOIN moms mo ON mo.id = i.mom_id
		LEFT JOIN users u ON u.id = i.assignee_id
		LEFT JOIN users du ON du.id = i.done_by
		WHERE i.project_id = $1 AND i.type = 'action' AND i.status = 'verified'
		  AND ($2 OR NOT i.is_done OR i.done_at > now() - interval '7 days')
		ORDER BY i.is_done, i.due_date NULLS LAST, i.id`, id, all)
	if err != nil {
		return err
	}
	defer rows.Close()
	uid := middleware.UserID(c)
	out := []ActionItem{}
	for rows.Next() {
		var a ActionItem
		var assignee *int64
		if err := rows.Scan(&a.ID, &a.Title, &assignee, &a.AssigneeID, &a.Assignee, &a.DueDate, &a.IsDone,
			&a.DoneBy, &a.DoneAt, &a.MomID, &a.MomTitle); err != nil {
			return err
		}
		a.CanToggle = canToggleAction(access, assignee, uid)
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"actions": out})
}

// Centang action item: PM proyek/Admin, atau anggota yang jadi PIC-nya.
func canToggleAction(a projectAccess, assignee *int64, uid int64) bool {
	return a.CanManage() || (a.CanContribute() && assignee != nil && *assignee == uid)
}

// PATCH /mom-items/:id/done  body {"done": true}
func (h *Handler) SetActionDone(c *fiber.Ctx) error {
	itemUID := c.Params("id")
	itemID, err := h.lookupID(c.UserContext(), entity{"mom_items", "Action item tidak ditemukan"}, itemUID)
	if err != nil {
		return err
	}
	var body struct {
		Done bool `json:"done"`
	}
	if err := c.BodyParser(&body); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	ctx := c.UserContext()
	var projectID int64
	var assignee *int64
	var itemType, status string
	err = h.db.QueryRow(ctx, `SELECT project_id, assignee_id, type, status FROM mom_items WHERE id = $1`, itemID).
		Scan(&projectID, &assignee, &itemType, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return fiber.NewError(fiber.StatusNotFound, "Action item tidak ditemukan")
	}
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, projectID)
	if err != nil {
		return fiber.NewError(fiber.StatusNotFound, "Action item tidak ditemukan")
	}
	if itemType != "action" || status != "verified" {
		return fiber.NewError(fiber.StatusNotFound, "Action item tidak ditemukan")
	}
	uid := middleware.UserID(c)
	if !canToggleAction(access, assignee, uid) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PIC task ini atau PM proyek yang bisa menandai selesai")
	}
	if _, err := h.db.Exec(ctx, `
		UPDATE mom_items SET is_done = $2,
		       done_by = CASE WHEN $2 THEN $3::bigint END,
		       done_at = CASE WHEN $2 THEN now() END
		WHERE id = $1`, itemID, body.Done, uid); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"id": itemUID, "isDone": body.Done})
}

// POST /projects/:id/links — anggota proyek menambah link dokumen tingkat proyek.
func (h *Handler) CreateLink(c *fiber.Ctx) error {
	id, err := h.projectIDParam(c)
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, id)
	if err != nil {
		return err
	}
	if !access.CanContribute() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya anggota proyek yang bisa menambah link")
	}
	var in linkInput
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	in.URL = strings.TrimSpace(in.URL)
	in.Label = strings.TrimSpace(in.Label)
	if !isHTTPURL(in.URL) {
		return fiber.NewError(fiber.StatusBadRequest, "Link harus diawali http:// atau https://")
	}
	if in.Label == "" {
		in.Label = in.URL
	}
	var l DocLink
	if err := h.db.QueryRow(c.UserContext(), `
		INSERT INTO document_links (project_id, label, url, kind, added_by) VALUES ($1, $2, $3, $4, $5)
		RETURNING uid::text, label, url, kind`,
		id, in.Label, in.URL, linkKind(in.URL), middleware.UserID(c)).Scan(&l.ID, &l.Label, &l.URL, &l.Kind); err != nil {
		return err
	}
	return c.Status(fiber.StatusCreated).JSON(l)
}

// DELETE /links/:id — link proyek; boleh dihapus PM/Admin atau yang menambahkannya.
func (h *Handler) DeleteLink(c *fiber.Ctx) error {
	linkID, err := h.paramID(c, "id", entLink)
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	var projectID int64
	var momID, addedBy *int64
	err = h.db.QueryRow(ctx, `SELECT project_id, mom_id, added_by FROM document_links WHERE id = $1`, linkID).
		Scan(&projectID, &momID, &addedBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return fiber.NewError(fiber.StatusNotFound, "Link tidak ditemukan")
	}
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, projectID)
	if err != nil {
		return fiber.NewError(fiber.StatusNotFound, "Link tidak ditemukan")
	}
	if momID != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Link ini bagian dari MoM; hapus lewat editor MoM")
	}
	uid := middleware.UserID(c)
	if !access.CanManage() && !(access.CanContribute() && addedBy != nil && *addedBy == uid) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau yang menambahkan link ini yang bisa menghapusnya")
	}
	if _, err := h.db.Exec(ctx, `DELETE FROM document_links WHERE id = $1`, linkID); err != nil {
		return err
	}
	return c.SendStatus(fiber.StatusNoContent)
}
