package handler

import (
	"context"
	"encoding/json"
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
//   - Simpan MoM = edit langsung (tanpa versi). Isi MoM ada di satu baris mom_versions.

type MomSummary struct {
	ID               string    `json:"id"`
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
	UserID   string `json:"userId"`
	Name     string `json:"name"`
	Initials string `json:"initials"`
}

// SowRow: bentuk di API (assigneeId = UUID user).
type SowRow struct {
	AssigneeID   *string `json:"assigneeId"`
	AssigneeName string  `json:"assigneeName"` // PIC tamu (tanpa akun); dipakai kalau assigneeId null
	Task         string  `json:"task"`
	DueDate      *string `json:"dueDate"` // YYYY-MM-DD atau null
}

// sowStored: bentuk di JSONB mom_versions.scope_of_work (assigneeId = id integer user),
// dipakai join di syncSowItems dan buildAIInput.
type sowStored struct {
	AssigneeID   int64   `json:"assigneeId,omitempty"`
	AssigneeName string  `json:"assigneeName,omitempty"` // hanya untuk PIC tamu
	Task         string  `json:"task"`
	DueDate      *string `json:"dueDate"`
}

type MomVersionInfo struct {
	Version   int       `json:"version"`
	CreatedAt time.Time `json:"createdAt"`
	CreatedBy string    `json:"createdBy"`
}

type MomDetail struct {
	ID             string           `json:"id"`
	ProjectID      string           `json:"projectId"`
	Title          string           `json:"title"`
	MeetingDate    string           `json:"meetingDate"`
	Status         string           `json:"status"`
	FathomURL      string           `json:"fathomUrl"`
	CurrentVersion int              `json:"currentVersion"`
	Version        int              `json:"version"` // versi yang sedang ditampilkan
	Participants   []Participant    `json:"participants"`
	Guests         []string         `json:"guests"` // peserta tanpa akun (nama dari transkrip)
	ScopeOfWork    []SowRow         `json:"scopeOfWork"`
	Note           string           `json:"note"`    // teks polos, diturunkan dari noteDoc
	NoteDoc        json.RawMessage  `json:"noteDoc"` // dokumen kaya (Tiptap JSON)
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
	id, err := h.projectIDParam(c)
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, id)
	if err != nil {
		return err
	}
	manage := access.CanManage()

	rows, err := h.db.Query(c.UserContext(), `
		SELECT m.uid::text, m.title, to_char(m.meeting_date, 'YYYY-MM-DD'), m.status, m.current_version,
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
	momID, err := h.momIDParam(c)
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
		SELECT m.uid::text, p.uid::text, m.title, to_char(m.meeting_date, 'YYYY-MM-DD'), m.status,
		       COALESCE(m.fathom_url, ''), m.current_version, v.version,
		       COALESCE((SELECT jsonb_agg(jsonb_build_object('userId', u.uid::text, 'name', u.name) ORDER BY u.name)
		                 FROM jsonb_array_elements(v.participants) e
		                 JOIN users u ON u.id = (e->>'userId')::bigint), '[]'::jsonb),
		       COALESCE((SELECT jsonb_agg(e.j->>'name' ORDER BY e.ord)
		                 FROM jsonb_array_elements(v.participants) WITH ORDINALITY AS e(j, ord)
		                 WHERE e.j ? 'name' AND NOT e.j ? 'userId'), '[]'::jsonb),
		       -- JSONB menyimpan id integer user; ke API dikirim UUID-nya.
		       COALESCE((SELECT jsonb_agg(jsonb_build_object(
		                    'assigneeId', u.uid::text, 'assigneeName', COALESCE(u.name, e.j->>'assigneeName', ''),
		                    'task', e.j->'task', 'dueDate', e.j->'dueDate') ORDER BY e.ord)
		                 FROM jsonb_array_elements(v.scope_of_work) WITH ORDINALITY AS e(j, ord)
		                 LEFT JOIN users u ON u.id = (e.j->>'assigneeId')::bigint), '[]'::jsonb),
		       v.note, COALESCE(v.note_doc, '{"type":"doc","content":[]}'::jsonb), v.transcript,
		       cu.name, pu.name, m.published_at, m.updated_at
		FROM moms m
		JOIN projects p ON p.id = m.project_id
		JOIN mom_versions v ON v.mom_id = m.id
		     AND v.version = CASE WHEN $2 > 0 THEN $2 ELSE m.current_version END
		JOIN users cu ON cu.id = m.created_by
		LEFT JOIN users pu ON pu.id = m.published_by
		WHERE m.id = $1`, momID, version,
	).Scan(&d.ID, &d.ProjectID, &d.Title, &d.MeetingDate, &d.Status, &d.FathomURL, &d.CurrentVersion,
		&d.Version, &d.Participants, &d.Guests, &d.ScopeOfWork, &d.Note, &d.NoteDoc, &d.Transcript,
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
	if d.Guests == nil {
		d.Guests = []string{}
	}

	rows, err := h.db.Query(ctx, `SELECT uid::text, label, url, kind FROM document_links WHERE mom_id = $1 ORDER BY id`, momID)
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
	Title        string   `json:"title"`
	MeetingDate  string   `json:"meetingDate"`
	FathomURL    string   `json:"fathomUrl"`
	Participants []string `json:"participants"` // UUID user
	Guests       []string `json:"guests"`       // nama peserta tanpa akun
	ScopeOfWork  []SowRow `json:"scopeOfWork"`
	// NoteDoc diutamakan. Note (teks polos) hanya untuk klien lama; diubah jadi paragraf.
	NoteDoc    json.RawMessage `json:"noteDoc"`
	Note       string          `json:"note"`
	Transcript string          `json:"transcript"`
	Links      []linkInput     `json:"links"`

	noteDocClean json.RawMessage // hasil parseDoc, diisi validate()
}

// participantRef: elemen mom_versions.participants. Anggota = {"userId": id}, tamu = {"name": "..."}.
type participantRef struct {
	UserID int64  `json:"userId,omitempty"`
	Name   string `json:"name,omitempty"`
}

func (in *momInput) validate() error {
	bad := func(msg string) error { return fiber.NewError(fiber.StatusBadRequest, msg) }
	raw := in.NoteDoc
	if (len(raw) == 0 || string(raw) == "null") && strings.TrimSpace(in.Note) != "" {
		raw = plainToDoc(in.Note)
	}
	doc, text, err := parseDoc(raw)
	if err != nil {
		return bad(err.Error())
	}
	in.noteDocClean, in.Note = doc, text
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
		in.Participants = []string{}
	}
	guests := []string{}
	seenGuest := map[string]bool{}
	for _, g := range in.Guests {
		g = strings.Join(strings.Fields(g), " ")
		if r := []rune(g); len(r) > 80 {
			g = string(r[:80])
		}
		if g != "" && !seenGuest[strings.ToLower(g)] {
			seenGuest[strings.ToLower(g)] = true
			guests = append(guests, g)
		}
	}
	if len(guests) > 50 {
		return bad("Terlalu banyak peserta tamu")
	}
	in.Guests = guests
	if in.ScopeOfWork == nil {
		in.ScopeOfWork = []SowRow{}
	}
	for i := range in.ScopeOfWork {
		r := &in.ScopeOfWork[i]
		r.Task = strings.TrimSpace(r.Task)
		if r.Task == "" {
			return bad("Setiap baris Scope of Work wajib punya task")
		}
		r.AssigneeName = strings.Join(strings.Fields(r.AssigneeName), " ")
		if r.AssigneeID != nil && *r.AssigneeID == "" {
			r.AssigneeID = nil
		}
		if r.AssigneeID == nil && r.AssigneeName == "" {
			return bad("Setiap task di Scope of Work wajib punya PIC")
		}
		if r.AssigneeID != nil {
			r.AssigneeName = ""
		} else if n := []rune(r.AssigneeName); len(n) > 80 {
			r.AssigneeName = string(n[:80])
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

// momUsers: peserta & Scope of Work dalam bentuk simpanan (id integer user).
type momUsers struct {
	ids          []int64 // semua user yang disebut, tanpa duplikat
	participants []participantRef
	sow          []sowStored
}

// resolveUsers menerjemahkan UUID peserta & PIC dari request menjadi id integer.
func (h *Handler) resolveUsers(ctx context.Context, in *momInput) (momUsers, error) {
	norm := func(s string) string { return strings.ToLower(strings.TrimSpace(s)) }
	uids := []string{}
	seen := map[string]bool{}
	add := func(u string) {
		if !seen[u] {
			seen[u] = true
			uids = append(uids, u)
		}
	}
	for _, u := range in.Participants {
		add(norm(u))
	}
	for _, r := range in.ScopeOfWork {
		if r.AssigneeID != nil {
			add(norm(*r.AssigneeID))
		}
	}
	ids, err := h.lookupIDs(ctx, entUser, uids, "Ada peserta atau PIC yang tidak dikenal")
	if err != nil {
		return momUsers{}, err
	}
	byUID := make(map[string]int64, len(uids))
	for i, u := range uids {
		byUID[u] = ids[i]
	}

	out := momUsers{ids: ids, participants: []participantRef{}, sow: make([]sowStored, 0, len(in.ScopeOfWork))}
	added := map[int64]bool{}
	for _, u := range in.Participants {
		id := byUID[norm(u)]
		if !added[id] {
			added[id] = true
			out.participants = append(out.participants, participantRef{UserID: id})
		}
	}
	for _, g := range in.Guests {
		out.participants = append(out.participants, participantRef{Name: g})
	}
	for _, r := range in.ScopeOfWork {
		s := sowStored{AssigneeName: r.AssigneeName, Task: r.Task, DueDate: r.DueDate}
		if r.AssigneeID != nil {
			s.AssigneeID = byUID[norm(*r.AssigneeID)]
		}
		out.sow = append(out.sow, s)
	}
	return out, nil
}

// POST /projects/:id/moms — PM proyek/Admin. MoM baru selalu draft, versi 1.
func (h *Handler) CreateMom(c *fiber.Ctx) error {
	projectID, err := h.projectIDParam(c)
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
	users, err := h.resolveUsers(ctx, &in)
	if err != nil {
		return err
	}
	var momID int64
	var momUID string
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		if err := checkUsersExist(ctx, tx, users.ids); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO moms (project_id, title, meeting_date, fathom_url, created_by)
			VALUES ($1, $2, $3::date, NULLIF($4, ''), $5) RETURNING id, uid::text`,
			projectID, in.Title, in.MeetingDate, in.FathomURL, uid).Scan(&momID, &momUID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO mom_versions (mom_id, version, participants, scope_of_work, note, note_doc, transcript, created_by)
			VALUES ($1, 1, $2, $3, $4, $5, $6, $7)`,
			momID, users.participants, users.sow, in.Note, in.noteDocClean, in.Transcript, uid); err != nil {
			return err
		}
		return replaceMomLinks(ctx, tx, projectID, momID, uid, in.Links)
	})
	if err != nil {
		return err
	}
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{"id": momUID, "version": 1})
}

// PUT /moms/:id — PM proyek/Admin.
func (h *Handler) UpdateMom(c *fiber.Ctx) error {
	momID, err := h.momIDParam(c)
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
	users, err := h.resolveUsers(ctx, &in)
	if err != nil {
		return err
	}
	var version int
	var momUID string
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		if err := checkUsersExist(ctx, tx, users.ids); err != nil {
			return err
		}
		// Kunci baris MoM supaya dua simpan bersamaan tidak saling menimpa setengah jalan.
		var status string
		if err := tx.QueryRow(ctx, `SELECT status, current_version, uid::text FROM moms WHERE id = $1 FOR UPDATE`, momID).
			Scan(&status, &version, &momUID); err != nil {
			return err
		}

		if _, err := tx.Exec(ctx, `
			UPDATE mom_versions SET participants = $3, scope_of_work = $4, note = $5, note_doc = $6, transcript = $7
			WHERE mom_id = $1 AND version = $2`,
			momID, version, users.participants, users.sow, in.Note, in.noteDocClean, in.Transcript); err != nil {
			return err
		}

		if _, err := tx.Exec(ctx, `
			UPDATE moms SET title = $2, meeting_date = $3::date, fathom_url = NULLIF($4, ''),
			       current_version = $5, updated_at = now()
			WHERE id = $1`,
			momID, in.Title, in.MeetingDate, in.FathomURL, version); err != nil {
			return err
		}
		// MoM terbit: action item langsung mengikuti Scope of Work yang baru diedit.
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
	return c.JSON(fiber.Map{"id": momUID, "version": version})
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
	case strings.Contains(u, "notion.so"), strings.Contains(u, "notion.site"), strings.Contains(u, "notion.com"):
		return "notion"
	case strings.Contains(u, "drive.google.com"), strings.Contains(u, "docs.google.com"):
		return "drive"
	case strings.Contains(u, "fathom.video"):
		return "fathom"
	}
	return "other"
}

// DELETE /moms/:id — PM proyek/Admin. Menghapus MoM (draf maupun terbit) beserta versinya, saran AI,
// keputusan & action item dari MoM ini, link, dan lampiran (termasuk file di disk).
// Keputusan di MoM lain yang menggantikan keputusan dari MoM ini tetap ada; tautan "menggantikan"-nya dilepas.
func (h *Handler) DeleteMom(c *fiber.Ctx) error {
	momID, err := h.momIDParam(c)
	if err != nil {
		return err
	}
	ref, err := h.loadMom(c, momID)
	if err != nil {
		return err
	}
	if !ref.access.CanManage() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau Admin yang bisa menghapus MoM")
	}
	ctx := c.UserContext()
	var files []string
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM moms WHERE id = $1 FOR UPDATE`, momID); err != nil {
			return err
		}
		// Path file dikumpulkan dulu; file dihapus setelah transaksi berhasil.
		rows, err := tx.Query(ctx, `SELECT storage_path FROM mom_attachments WHERE mom_id = $1 AND storage_path IS NOT NULL`, momID)
		if err != nil {
			return err
		}
		for rows.Next() {
			var p string
			if err := rows.Scan(&p); err != nil {
				rows.Close()
				return err
			}
			files = append(files, p)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		// Lepas tautan dari keputusan MoM lain yang menggantikan keputusan di MoM ini.
		if _, err := tx.Exec(ctx, `
			UPDATE mom_items SET supersedes_id = NULL
			WHERE mom_id <> $1 AND supersedes_id IN (SELECT id FROM mom_items WHERE mom_id = $1)`, momID); err != nil {
			return err
		}
		// Sisanya (versi, item, log AI, link, lampiran, komentar) terhapus lewat ON DELETE CASCADE.
		if _, err := tx.Exec(ctx, `DELETE FROM moms WHERE id = $1`, momID); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE projects SET updated_at = now() WHERE id = $1`, ref.projectID)
		return err
	})
	if err != nil {
		return err
	}
	for _, f := range files {
		h.removeUpload(f)
	}
	return c.SendStatus(fiber.StatusNoContent)
}
