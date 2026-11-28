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

// Aturan MoM:
//   - Hanya PM proyek/Admin yang membuat & mengedit MoM.
//   - Pembaca lain hanya melihat MoM berstatus published.
//   - Simpan MoM draft/review = timpa versi saat ini.
//     Simpan MoM published = versi baru (mom_versions), versi lama tetap bisa dibuka.

type MomSummary struct {
	ID               int64     `json:"id"`
	Title            string    `json:"title"`
	MeetingDate      string    `json:"meetingDate"` // YYYY-MM-DD
	Status           string    `json:"status"`
	Version          int       `json:"version"`
	ParticipantCount int       `json:"participantCount"`
	HasFathom        bool      `json:"hasFathom"`
	HasTranscript    bool      `json:"hasTranscript"`
	ReviewCount      int64     `json:"reviewCount"`
	UpdatedAt        time.Time `json:"updatedAt"`
}

type Participant struct {
	UserID   int64  `json:"userId"`
	Name     string `json:"name"`
	Initials string `json:"initials"`
}

type SowRow struct {
	AssigneeID *int64  `json:"assigneeId"`
	Task       string  `json:"task"`
	DueDate    *string `json:"dueDate"` // YYYY-MM-DD atau null
}

type MomVersionInfo struct {
	Version   int       `json:"version"`
	CreatedAt time.Time `json:"createdAt"`
	CreatedBy string    `json:"createdBy"`
}

type MomDetail struct {
	ID             int64            `json:"id"`
	ProjectID      int64            `json:"projectId"`
	Title          string           `json:"title"`
	MeetingDate    string           `json:"meetingDate"`
	Status         string           `json:"status"`
	FathomURL      string           `json:"fathomUrl"`
	CurrentVersion int              `json:"currentVersion"`
	Version        int              `json:"version"` // versi yang sedang ditampilkan
	Participants   []Participant    `json:"participants"`
	ScopeOfWork    []SowRow         `json:"scopeOfWork"`
	Note           string           `json:"note"`
	Transcript     string           `json:"transcript"`
	Links          []DocLink        `json:"links"`
	Versions       []MomVersionInfo `json:"versions"`
	CreatedBy      string           `json:"createdBy"`
	PublishedBy    *string          `json:"publishedBy"`
	PublishedAt    *time.Time       `json:"publishedAt"`
	UpdatedAt      time.Time        `json:"updatedAt"`
	CanManage      bool             `json:"canManage"`
}

// GET /projects/:id/moms
func (h *Handler) ListMoms(c *fiber.Ctx) error {
	id, err := projectIDParam(c)
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, id)
	if err != nil {
		return err
	}
	manage := access.CanManage()

	rows, err := h.db.Query(c.UserContext(), `
		SELECT m.id, m.title, to_char(m.meeting_date, 'YYYY-MM-DD'), m.status, m.current_version,
		       jsonb_array_length(v.participants),
		       COALESCE(m.fathom_url, '') <> '', v.transcript <> '',
		       (SELECT count(*) FROM mom_items i WHERE i.mom_id = m.id AND i.status IN ('suggested', 'approved')),
		       m.updated_at
		FROM moms m
		JOIN mom_versions v ON v.mom_id = m.id AND v.version = m.current_version
		WHERE m.project_id = $1 AND ($2 OR m.status = 'published')
		ORDER BY m.meeting_date DESC, m.updated_at DESC`, id, manage)
	if err != nil {
		return err
	}
	defer rows.Close()

	moms := []MomSummary{}
	for rows.Next() {
		var m MomSummary
		if err := rows.Scan(&m.ID, &m.Title, &m.MeetingDate, &m.Status, &m.Version, &m.ParticipantCount,
			&m.HasFathom, &m.HasTranscript, &m.ReviewCount, &m.UpdatedAt); err != nil {
			return err
		}
		if !manage {
			m.ReviewCount = 0
		}
		moms = append(moms, m)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"moms": moms})
}

// GET /moms/:id?version=N
func (h *Handler) GetMom(c *fiber.Ctx) error {
	momID, err := momIDParam(c)
	if err != nil {
		return err
	}
	ref, err := h.loadMom(c, momID)
	if err != nil {
		return err
	}
	version := c.QueryInt("version", 0)
	d, err := h.queryMom(c.UserContext(), momID, version)
	if err != nil {
		return err
	}
	d.CanManage = ref.access.CanManage()
	return c.JSON(d)
}

func (h *Handler) queryMom(ctx context.Context, momID int64, version int) (*MomDetail, error) {
	d := &MomDetail{Links: []DocLink{}, Versions: []MomVersionInfo{}}
	err := h.db.QueryRow(ctx, `
		SELECT m.id, m.project_id, m.title, to_char(m.meeting_date, 'YYYY-MM-DD'), m.status,
		       COALESCE(m.fathom_url, ''), m.current_version, v.version,
		       COALESCE((SELECT jsonb_agg(jsonb_build_object('userId', u.id, 'name', u.name) ORDER BY u.name)
		                 FROM jsonb_array_elements(v.participants) e
		                 JOIN users u ON u.id = (e->>'userId')::bigint), '[]'::jsonb),
		       v.scope_of_work, v.note, v.transcript,
		       cu.name, pu.name, m.published_at, m.updated_at
		FROM moms m
		JOIN mom_versions v ON v.mom_id = m.id
		     AND v.version = CASE WHEN $2 > 0 THEN $2 ELSE m.current_version END
		JOIN users cu ON cu.id = m.created_by
		LEFT JOIN users pu ON pu.id = m.published_by
		WHERE m.id = $1`, momID, version,
	).Scan(&d.ID, &d.ProjectID, &d.Title, &d.MeetingDate, &d.Status, &d.FathomURL, &d.CurrentVersion,
		&d.Version, &d.Participants, &d.ScopeOfWork, &d.Note, &d.Transcript,
		&d.CreatedBy, &d.PublishedBy, &d.PublishedAt, &d.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fiber.NewError(fiber.StatusNotFound, "Versi MoM tidak ditemukan")
	}
	if err != nil {
		return nil, err
	}
	for i := range d.Participants {
		d.Participants[i].Initials = initials(d.Participants[i].Name)
	}
	if d.ScopeOfWork == nil {
		d.ScopeOfWork = []SowRow{}
	}

	rows, err := h.db.Query(ctx, `SELECT id, label, url, kind FROM document_links WHERE mom_id = $1 ORDER BY id`, momID)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var l DocLink
		if err := rows.Scan(&l.ID, &l.Label, &l.URL, &l.Kind); err != nil {
			rows.Close()
			return nil, err
		}
		d.Links = append(d.Links, l)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}

	rows, err = h.db.Query(ctx, `
		SELECT v.version, v.created_at, u.name FROM mom_versions v JOIN users u ON u.id = v.created_by
		WHERE v.mom_id = $1 ORDER BY v.version DESC`, momID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var v MomVersionInfo
		if err := rows.Scan(&v.Version, &v.CreatedAt, &v.CreatedBy); err != nil {
			return nil, err
		}
		d.Versions = append(d.Versions, v)
	}
	return d, rows.Err()
}

type linkInput struct {
	Label string `json:"label"`
	URL   string `json:"url"`
}

type momInput struct {
	Title        string      `json:"title"`
	MeetingDate  string      `json:"meetingDate"`
	FathomURL    string      `json:"fathomUrl"`
	Participants []int64     `json:"participants"`
	ScopeOfWork  []SowRow    `json:"scopeOfWork"`
	Note         string      `json:"note"`
	Transcript   string      `json:"transcript"`
	Links        []linkInput `json:"links"`
}

type participantRef struct {
	UserID int64 `json:"userId"`
}

func (in *momInput) validate() error {
	bad := func(msg string) error { return fiber.NewError(fiber.StatusBadRequest, msg) }
	in.Title = strings.TrimSpace(in.Title)
	in.FathomURL = strings.TrimSpace(in.FathomURL)
	if in.Title == "" {
		return bad("Judul MoM wajib diisi")
	}
	if _, err := time.Parse("2006-01-02", in.MeetingDate); err != nil {
		return bad("Tanggal meeting tidak valid")
	}
	if in.FathomURL != "" && !isHTTPURL(in.FathomURL) {
		return bad("Link Fathom harus diawali http:// atau https://")
	}
	if in.Participants == nil {
		in.Participants = []int64{}
	}
	if in.ScopeOfWork == nil {
		in.ScopeOfWork = []SowRow{}
	}
	for i := range in.ScopeOfWork {
		r := &in.ScopeOfWork[i]
		r.Task = strings.TrimSpace(r.Task)
		if r.Task == "" {
			return bad("Setiap baris Scope of Work wajib punya task")
		}
		if r.AssigneeID == nil {
			return bad("Setiap task di Scope of Work wajib punya PIC")
		}
		if r.DueDate != nil && *r.DueDate == "" {
			r.DueDate = nil
		}
		if r.DueDate != nil {
			if _, err := time.Parse("2006-01-02", *r.DueDate); err != nil {
				return bad("Tenggat task tidak valid")
			}
		}
	}
	for i := range in.Links {
		l := &in.Links[i]
		l.Label = strings.TrimSpace(l.Label)
		l.URL = strings.TrimSpace(l.URL)
		if !isHTTPURL(l.URL) {
			return bad("Link file harus diawali http:// atau https://")
		}
		if l.Label == "" {
			l.Label = l.URL
		}
	}
	return nil
}

// userIDs: semua user yang disebut (peserta + PIC), tanpa duplikat.
func (in *momInput) userIDs() []int64 {
	seen := map[int64]bool{}
	out := []int64{}
	add := func(id int64) {
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	for _, id := range in.Participants {
		add(id)
	}
	for _, r := range in.ScopeOfWork {
		add(*r.AssigneeID)
	}
	return out
}

func (in *momInput) participantsJSON() []participantRef {
	out := make([]participantRef, 0, len(in.Participants))
	seen := map[int64]bool{}
	for _, id := range in.Participants {
		if !seen[id] {
			seen[id] = true
			out = append(out, participantRef{UserID: id})
		}
	}
	return out
}

// POST /projects/:id/moms — PM proyek/Admin. MoM baru selalu draft, versi 1.
func (h *Handler) CreateMom(c *fiber.Ctx) error {
	projectID, err := projectIDParam(c)
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, projectID)
	if err != nil {
		return err
	}
	if !access.CanManage() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau Admin yang bisa membuat MoM")
	}
	var in momInput
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	if err := in.validate(); err != nil {
		return err
	}

	ctx := c.UserContext()
	uid := middleware.UserID(c)
	var momID int64
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		if err := checkUsersExist(ctx, tx, in.userIDs()); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO moms (project_id, title, meeting_date, fathom_url, created_by)
			VALUES ($1, $2, $3::date, NULLIF($4, ''), $5) RETURNING id`,
			projectID, in.Title, in.MeetingDate, in.FathomURL, uid).Scan(&momID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO mom_versions (mom_id, version, participants, scope_of_work, note, transcript, created_by)
			VALUES ($1, 1, $2, $3, $4, $5, $6)`,
			momID, in.participantsJSON(), in.ScopeOfWork, in.Note, in.Transcript, uid); err != nil {
			return err
		}
		return replaceMomLinks(ctx, tx, projectID, momID, uid, in.Links)
	})
	if err != nil {
		return err
	}
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{"id": momID, "version": 1})
}

// PUT /moms/:id — PM proyek/Admin.
func (h *Handler) UpdateMom(c *fiber.Ctx) error {
	momID, err := momIDParam(c)
	if err != nil {
		return err
	}
	ref, err := h.loadMom(c, momID)
	if err != nil {
		return err
	}
	if !ref.access.CanManage() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau Admin yang bisa mengedit MoM")
	}
	var in momInput
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	if err := in.validate(); err != nil {
		return err
	}

	ctx := c.UserContext()
	uid := middleware.UserID(c)
	var version int
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		if err := checkUsersExist(ctx, tx, in.userIDs()); err != nil {
			return err
		}
		// Kunci baris MoM supaya dua simpan bersamaan tidak membuat nomor versi yang sama.
		var status string
		if err := tx.QueryRow(ctx, `SELECT status, current_version FROM moms WHERE id = $1 FOR UPDATE`, momID).
			Scan(&status, &version); err != nil {
			return err
		}

		if status == "published" {
			version++
			if _, err := tx.Exec(ctx, `
				INSERT INTO mom_versions (mom_id, version, participants, scope_of_work, note, transcript, created_by)
				VALUES ($1, $2, $3, $4, $5, $6, $7)`,
				momID, version, in.participantsJSON(), in.ScopeOfWork, in.Note, in.Transcript, uid); err != nil {
				return err
			}
		} else if _, err := tx.Exec(ctx, `
			UPDATE mom_versions SET participants = $3, scope_of_work = $4, note = $5, transcript = $6
			WHERE mom_id = $1 AND version = $2`,
			momID, version, in.participantsJSON(), in.ScopeOfWork, in.Note, in.Transcript); err != nil {
			return err
		}

		if _, err := tx.Exec(ctx, `
			UPDATE moms SET title = $2, meeting_date = $3::date, fathom_url = NULLIF($4, ''),
			       current_version = $5, updated_at = now()
			WHERE id = $1`,
			momID, in.Title, in.MeetingDate, in.FathomURL, version); err != nil {
			return err
		}
		// MoM terbit: action item langsung mengikuti Scope of Work versi baru.
		if status == "published" {
			if err := syncSowItems(ctx, tx, momID, uid); err != nil {
				return err
			}
		}
		return replaceMomLinks(ctx, tx, ref.projectID, momID, uid, in.Links)
	})
	if err != nil {
		return err
	}
	return c.JSON(fiber.Map{"id": momID, "version": version})
}

type momRef struct {
	projectID int64
	status    string
	access    projectAccess
}

// loadMom: 404 kalau MoM tidak ada, proyeknya tidak boleh dibaca, atau
// user bukan pengelola dan MoM belum terbit.
func (h *Handler) loadMom(c *fiber.Ctx, momID int64) (momRef, error) {
	var r momRef
	err := h.db.QueryRow(c.UserContext(), `SELECT project_id, status FROM moms WHERE id = $1`, momID).
		Scan(&r.projectID, &r.status)
	if errors.Is(err, pgx.ErrNoRows) {
		return r, fiber.NewError(fiber.StatusNotFound, "MoM tidak ditemukan")
	}
	if err != nil {
		return r, err
	}
	r.access, err = h.loadAccess(c, r.projectID)
	if err != nil {
		return r, fiber.NewError(fiber.StatusNotFound, "MoM tidak ditemukan")
	}
	if !r.access.CanManage() && r.status != "published" {
		return r, fiber.NewError(fiber.StatusNotFound, "MoM tidak ditemukan")
	}
	return r, nil
}

func momIDParam(c *fiber.Ctx) (int64, error) {
	id, err := c.ParamsInt("id")
	if err != nil || id <= 0 {
		return 0, fiber.NewError(fiber.StatusBadRequest, "ID MoM tidak valid")
	}
	return int64(id), nil
}

func checkUsersExist(ctx context.Context, tx pgx.Tx, ids []int64) error {
	if len(ids) == 0 {
		return nil
	}
	var n int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM users WHERE id = ANY($1)`, ids).Scan(&n); err != nil {
		return err
	}
	if n != len(ids) {
		return fiber.NewError(fiber.StatusBadRequest, "Ada peserta atau PIC yang tidak dikenal")
	}
	return nil
}

// replaceMomLinks: link file pendukung di MoM disimpan ulang setiap kali MoM disimpan.
func replaceMomLinks(ctx context.Context, tx pgx.Tx, projectID, momID, uid int64, links []linkInput) error {
	if _, err := tx.Exec(ctx, `DELETE FROM document_links WHERE mom_id = $1`, momID); err != nil {
		return err
	}
	for _, l := range links {
		if _, err := tx.Exec(ctx, `
			INSERT INTO document_links (project_id, mom_id, label, url, kind, added_by)
			VALUES ($1, $2, $3, $4, $5, $6)`,
			projectID, momID, l.Label, l.URL, linkKind(l.URL), uid); err != nil {
			return err
		}
	}
	return nil
}

func isHTTPURL(s string) bool {
	return strings.HasPrefix(s, "https://") || strings.HasPrefix(s, "http://")
}

func linkKind(url string) string {
	u := strings.ToLower(url)
	switch {
	case strings.Contains(u, "figma.com"):
		return "figma"
	case strings.Contains(u, "notion.so"), strings.Contains(u, "notion.site"):
		return "notion"
	case strings.Contains(u, "drive.google.com"), strings.Contains(u, "docs.google.com"):
		return "drive"
	case strings.Contains(u, "fathom.video"):
		return "fathom"
	}
	return "other"
}
