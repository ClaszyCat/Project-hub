package handler

import (
	"context"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/dipa/project-hub/api/internal/middleware"
)

type AdminOverview struct {
	Users struct {
		Total int64 `json:"total"`
		Admin int64 `json:"admin"`
		PM    int64 `json:"pm"`
		Staf  int64 `json:"staf"` // semua role divisi (selain admin & pm), aktif
	} `json:"users"`
	Projects struct {
		Total      int64 `json:"total"`
		Aktif      int64 `json:"aktif"`
		Restricted int64 `json:"restricted"`
	} `json:"projects"`
	Moms struct {
		Draft     int64 `json:"draft"`
		Review    int64 `json:"review"`
		Published int64 `json:"published"`
	} `json:"moms"`
	PendingItems int64 `json:"pendingItems"` // suggested + approved belum terbit
	AI           struct {
		Configured bool       `json:"configured"`
		Runs7d     int64      `json:"runs7d"`
		Failed7d   int64      `json:"failed7d"`
		LastRunAt  *time.Time `json:"lastRunAt"`
	} `json:"ai"`
	Recent []AdminActivity `json:"recent"`
}

type AdminActivity struct {
	Kind    string    `json:"kind"` // mom_published | ai_run | ai_failed | project_created
	Title   string    `json:"title"`
	Project string    `json:"project"`
	Actor   string    `json:"actor"`
	At      time.Time `json:"at"`
}

type AdminUser struct {
	User
	Projects   []AdminUserProject `json:"projects"`
	Created    time.Time          `json:"createdAt"`
	Active     bool               `json:"active"`
	DisabledAt *time.Time         `json:"disabledAt"`
	Self       bool               `json:"self"` // akun Admin yang sedang login
}

type AdminUserProject struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"`
}

// GET /admin/overview
func (h *Handler) AdminOverview(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	ctx := c.UserContext()
	var o AdminOverview
	if err := h.db.QueryRow(ctx, `
		SELECT
		  (SELECT count(*) FROM users),
		  (SELECT count(*) FROM users WHERE role = 'admin'),
		  (SELECT count(*) FROM users WHERE role = 'pm'),
		  (SELECT count(*) FROM users WHERE role NOT IN ('admin', 'pm') AND disabled_at IS NULL),
		  (SELECT count(*) FROM projects),
		  (SELECT count(*) FROM projects WHERE status = 'aktif'),
		  (SELECT count(*) FROM projects WHERE visibility <> 'internal'), -- restricted + client
		  (SELECT count(*) FROM moms WHERE status = 'draft'),
		  (SELECT count(*) FROM moms WHERE status = 'review'),
		  (SELECT count(*) FROM moms WHERE status = 'published'),
		  (SELECT count(*) FROM mom_items WHERE status IN ('suggested', 'approved')),
		  (SELECT count(*) FROM ai_runs WHERE created_at > now() - interval '7 days'),
		  (SELECT count(*) FROM ai_runs WHERE created_at > now() - interval '7 days' AND error IS NOT NULL),
		  (SELECT max(created_at) FROM ai_runs)`,
	).Scan(&o.Users.Total, &o.Users.Admin, &o.Users.PM, &o.Users.Staf,
		&o.Projects.Total, &o.Projects.Aktif, &o.Projects.Restricted,
		&o.Moms.Draft, &o.Moms.Review, &o.Moms.Published, &o.PendingItems,
		&o.AI.Runs7d, &o.AI.Failed7d, &o.AI.LastRunAt); err != nil {
		return err
	}
	if s, err := h.llmConfig(ctx); err == nil {
		o.AI.Configured = s.BaseURL != ""
	}

	rows, err := h.db.Query(ctx, `
		SELECT * FROM (
			SELECT 'mom_published', m.title, p.name, COALESCE(u.name, ''), m.published_at
			FROM moms m JOIN projects p ON p.id = m.project_id LEFT JOIN users u ON u.id = m.published_by
			WHERE m.published_at IS NOT NULL
			UNION ALL
			SELECT CASE WHEN r.error IS NULL THEN 'ai_run' ELSE 'ai_failed' END, m.title, p.name, COALESCE(u.name, ''), r.created_at
			FROM ai_runs r JOIN mom_versions v ON v.id = r.mom_version_id JOIN moms m ON m.id = v.mom_id
			JOIN projects p ON p.id = m.project_id LEFT JOIN users u ON u.id = r.created_by
			UNION ALL
			SELECT 'project_created', p.name, p.name, COALESCE(u.name, ''), p.created_at
			FROM projects p LEFT JOIN users u ON u.id = p.created_by
		) a ORDER BY 5 DESC LIMIT 15`)
	if err != nil {
		return err
	}
	defer rows.Close()
	o.Recent = []AdminActivity{}
	for rows.Next() {
		var a AdminActivity
		if err := rows.Scan(&a.Kind, &a.Title, &a.Project, &a.Actor, &a.At); err != nil {
			return err
		}
		o.Recent = append(o.Recent, a)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(o)
}

// GET /admin/users — semua user + proyek tempat mereka jadi anggota.
func (h *Handler) AdminListUsers(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	out, err := h.listAdminUsers(c.UserContext(), "")
	if err != nil {
		return err
	}
	me := middleware.UserID(c)
	var meUID string
	if err := h.db.QueryRow(c.UserContext(), `SELECT uid::text FROM users WHERE id = $1`, me).Scan(&meUID); err != nil {
		return err
	}
	for i := range out {
		out[i].Self = out[i].ID == meUID
	}
	return c.JSON(fiber.Map{"users": out})
}

// listAdminUsers: semua user (uid kosong) atau satu user. Aktif dulu, lalu Admin, PM, lalu divisi.
func (h *Handler) listAdminUsers(ctx context.Context, uid string) ([]AdminUser, error) {
	rows, err := h.db.Query(ctx, `
		SELECT u.uid::text, u.name, u.email, u.role, u.created_at, u.disabled_at, u.must_change_password,
		       COALESCE((SELECT jsonb_agg(jsonb_build_object('id', p.uid::text, 'name', p.name, 'role', m.role) ORDER BY p.name)
		                 FROM project_members m JOIN projects p ON p.id = m.project_id
		                 WHERE m.user_id = u.id), '[]'::jsonb)
		FROM users u
		WHERE $1 = '' OR u.uid::text = $1
		ORDER BY u.disabled_at IS NOT NULL, CASE u.role WHEN 'admin' THEN 0 WHEN 'pm' THEN 1 ELSE 2 END, u.name`, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []AdminUser{}
	for rows.Next() {
		var u AdminUser
		if err := rows.Scan(&u.ID, &u.Name, &u.Email, &u.Role, &u.Created, &u.DisabledAt, &u.MustChangePassword, &u.Projects); err != nil {
			return nil, err
		}
		u.Initials = initials(u.Name)
		u.Active = u.DisabledAt == nil
		out = append(out, u)
	}
	return out, rows.Err()
}
