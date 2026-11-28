package handler

import (
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/dipa/project-hub/api/internal/middleware"
)

type ProjectSummary struct {
	ID             int64     `json:"id"`
	Name           string    `json:"name"`
	Client         string    `json:"client"`
	Status         string    `json:"status"`
	Visibility     string    `json:"visibility"`
	Services       []string  `json:"services"`
	PIC            *string   `json:"pic"`
	PICCount       int64     `json:"picCount"`
	ReviewCount    int64     `json:"reviewCount"`
	LastMomTitle   *string   `json:"lastMomTitle"`
	LastActivityAt time.Time `json:"lastActivityAt"`
	MyRole         *string   `json:"myRole"`
}

// Kondisi visibilitas: $1 = user id, $2 = is admin
const visibleToUser = `($2 OR p.visibility = 'internal' OR EXISTS (
	SELECT 1 FROM project_members vm WHERE vm.project_id = p.id AND vm.user_id = $1))`

// GET /projects?status=&visibility=&q=
func (h *Handler) ListProjects(c *fiber.Ctx) error {
	ctx := c.UserContext()
	uid := middleware.UserID(c)
	admin := middleware.IsAdmin(c)
	status := c.Query("status")
	visibility := c.Query("visibility")
	q := strings.TrimSpace(c.Query("q"))

	rows, err := h.db.Query(ctx, `
		SELECT p.id, p.name, cl.name, p.status, p.visibility,
		       COALESCE((SELECT array_agg(s.name ORDER BY s.name)
		                 FROM project_services ps JOIN services s ON s.id = ps.service_id
		                 WHERE ps.project_id = p.id), '{}'::text[]),
		       (SELECT u.name FROM project_members m JOIN users u ON u.id = m.user_id
		         WHERE m.project_id = p.id AND m.role = 'pm' ORDER BY m.added_at LIMIT 1),
		       (SELECT count(*) FROM project_members m WHERE m.project_id = p.id AND m.role = 'pm'),
		       (SELECT count(*) FROM mom_items i WHERE i.project_id = p.id AND i.status = 'suggested'),
		       lm.title,
		       COALESCE(lm.updated_at, p.updated_at),
		       (SELECT m.role FROM project_members m WHERE m.project_id = p.id AND m.user_id = $1)
		FROM projects p
		JOIN clients cl ON cl.id = p.client_id
		LEFT JOIN LATERAL (
			SELECT mo.title, mo.updated_at FROM moms mo
			WHERE mo.project_id = p.id ORDER BY mo.updated_at DESC LIMIT 1
		) lm ON true
		WHERE `+visibleToUser+`
		  AND ($3 = '' OR p.status = $3)
		  AND ($4 = '' OR p.visibility = $4)
		  AND ($5 = '' OR p.name ILIKE '%' || $5 || '%' OR cl.name ILIKE '%' || $5 || '%')
		ORDER BY (p.status = 'aktif') DESC, COALESCE(lm.updated_at, p.updated_at) DESC`,
		uid, admin, status, visibility, q)
	if err != nil {
		return err
	}
	defer rows.Close()

	projects := []ProjectSummary{}
	for rows.Next() {
		var p ProjectSummary
		if err := rows.Scan(&p.ID, &p.Name, &p.Client, &p.Status, &p.Visibility, &p.Services,
			&p.PIC, &p.PICCount, &p.ReviewCount, &p.LastMomTitle, &p.LastActivityAt, &p.MyRole); err != nil {
			return err
		}
		// Jumlah "perlu review" hanya relevan untuk yang bisa memverifikasi.
		if !admin && (p.MyRole == nil || *p.MyRole != "pm") {
			p.ReviewCount = 0
		}
		projects = append(projects, p)
	}
	if err := rows.Err(); err != nil {
		return err
	}

	var total int64
	if err := h.db.QueryRow(ctx, `SELECT count(*) FROM projects p WHERE `+visibleToUser, uid, admin).Scan(&total); err != nil {
		return err
	}

	return c.JSON(fiber.Map{"projects": projects, "total": total})
}

type Member struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Initials string `json:"initials"`
	Role     string `json:"role"`
}

type DocLink struct {
	ID    int64  `json:"id"`
	Label string `json:"label"`
	URL   string `json:"url"`
	Kind  string `json:"kind"`
}

type Decision struct {
	ID         int64      `json:"id"`
	Title      string     `json:"title"`
	Reason     string     `json:"reason"`
	VerifiedAt *time.Time `json:"verifiedAt"`
	VerifiedBy string     `json:"verifiedBy"`
	MomID      int64      `json:"momId"`
	MomTitle   string     `json:"momTitle"`
}

type ProjectDetail struct {
	ID              int64      `json:"id"`
	Name            string     `json:"name"`
	Client          string     `json:"client"`
	Description     string     `json:"description"`
	Status          string     `json:"status"`
	Visibility      string     `json:"visibility"`
	Services        []string   `json:"services"`
	Members         []Member   `json:"members"`
	Links           []DocLink  `json:"links"`
	RecentDecisions []Decision `json:"recentDecisions"`
	ReviewCount     int64      `json:"reviewCount"`
	MyRole          *string    `json:"myRole"`
	CanManage       bool       `json:"canManage"`
	CanContribute   bool       `json:"canContribute"`
}

// GET /projects/:id
func (h *Handler) GetProject(c *fiber.Ctx) error {
	ctx := c.UserContext()
	id, err := projectIDParam(c)
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, id)
	if err != nil {
		return err
	}

	d := ProjectDetail{
		MyRole:        access.MyRole,
		CanManage:     access.CanManage(),
		CanContribute: access.CanContribute(),
		Members:       []Member{},
		Links:         []DocLink{},
	}
	err = h.db.QueryRow(ctx, `
		SELECT p.id, p.name, cl.name, p.description, p.status, p.visibility,
		       COALESCE((SELECT array_agg(s.name ORDER BY s.name)
		                 FROM project_services ps JOIN services s ON s.id = ps.service_id
		                 WHERE ps.project_id = p.id), '{}'::text[]),
		       (SELECT count(*) FROM mom_items i WHERE i.project_id = p.id AND i.status = 'suggested')
		FROM projects p JOIN clients cl ON cl.id = p.client_id
		WHERE p.id = $1`, id,
	).Scan(&d.ID, &d.Name, &d.Client, &d.Description, &d.Status, &d.Visibility, &d.Services, &d.ReviewCount)
	if err != nil {
		return err
	}
	if !d.CanManage {
		d.ReviewCount = 0
	}

	// Anggota
	rows, err := h.db.Query(ctx, `
		SELECT u.id, u.name, m.role FROM project_members m JOIN users u ON u.id = m.user_id
		WHERE m.project_id = $1 ORDER BY (m.role = 'pm') DESC, u.name`, id)
	if err != nil {
		return err
	}
	for rows.Next() {
		var m Member
		if err := rows.Scan(&m.ID, &m.Name, &m.Role); err != nil {
			rows.Close()
			return err
		}
		m.Initials = initials(m.Name)
		d.Members = append(d.Members, m)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	// Referensi dokumen tingkat proyek
	rows, err = h.db.Query(ctx, `
		SELECT id, label, url, kind FROM document_links
		WHERE project_id = $1 AND mom_id IS NULL ORDER BY id`, id)
	if err != nil {
		return err
	}
	for rows.Next() {
		var l DocLink
		if err := rows.Scan(&l.ID, &l.Label, &l.URL, &l.Kind); err != nil {
			rows.Close()
			return err
		}
		d.Links = append(d.Links, l)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	// 3 keputusan terverifikasi terakhir yang belum digantikan
	d.RecentDecisions, err = h.queryDecisions(c, id, 3)
	if err != nil {
		return err
	}

	return c.JSON(d)
}

// queryDecisions dipakai Overview (limit kecil) dan nanti Decision History.
func (h *Handler) queryDecisions(c *fiber.Ctx, projectID int64, limit int) ([]Decision, error) {
	rows, err := h.db.Query(c.UserContext(), `
		SELECT i.id, i.title, COALESCE(i.reason, ''), i.verified_at, COALESCE(u.name, ''), mo.id, mo.title
		FROM mom_items i
		JOIN moms mo ON mo.id = i.mom_id
		LEFT JOIN users u ON u.id = i.verified_by
		WHERE i.project_id = $1 AND i.type = 'decision' AND i.status = 'verified'
		  AND NOT EXISTS (SELECT 1 FROM mom_items n WHERE n.supersedes_id = i.id AND n.status = 'verified')
		ORDER BY i.verified_at DESC NULLS LAST
		LIMIT $2`, projectID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Decision{}
	for rows.Next() {
		var d Decision
		if err := rows.Scan(&d.ID, &d.Title, &d.Reason, &d.VerifiedAt, &d.VerifiedBy, &d.MomID, &d.MomTitle); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}
