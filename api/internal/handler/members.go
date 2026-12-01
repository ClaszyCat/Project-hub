package handler

import (
	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"
)

// GET /users — direktori karyawan, untuk memilih anggota proyek.
func (h *Handler) ListUsers(c *fiber.Ctx) error {
	rows, err := h.db.Query(c.UserContext(), `SELECT uid::text, name, email, role FROM users ORDER BY name`)
	if err != nil {
		return err
	}
	defer rows.Close()
	users := []User{}
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Name, &u.Email, &u.Role); err != nil {
			return err
		}
		u.Initials = initials(u.Name)
		users = append(users, u)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"users": users})
}

// GET /projects/:id/members — semua yang bisa membaca proyek.
func (h *Handler) ListMembers(c *fiber.Ctx) error {
	id, err := h.projectIDParam(c)
	if err != nil {
		return err
	}
	if _, err := h.loadAccess(c, id); err != nil {
		return err
	}
	members, err := h.queryMembers(c, id)
	if err != nil {
		return err
	}
	return c.JSON(fiber.Map{"members": members})
}

func (h *Handler) queryMembers(c *fiber.Ctx, projectID int64) ([]Member, error) {
	rows, err := h.db.Query(c.UserContext(), `
		SELECT u.uid::text, u.name, m.role, u.role FROM project_members m JOIN users u ON u.id = m.user_id
		WHERE m.project_id = $1 ORDER BY (m.role = 'pm') DESC, u.name`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Member{}
	for rows.Next() {
		var m Member
		if err := rows.Scan(&m.ID, &m.Name, &m.Role, &m.GlobalRole); err != nil {
			return nil, err
		}
		m.Initials = initials(m.Name)
		out = append(out, m)
	}
	return out, rows.Err()
}

type memberInput struct {
	UserID string `json:"userId"`
	Role   string `json:"role"`
}

// POST /projects/:id/members — tambah anggota atau ubah role-nya. PM proyek/Admin.
func (h *Handler) UpsertMember(c *fiber.Ctx) error {
	id, err := h.requireManage(c)
	if err != nil {
		return err
	}
	var in memberInput
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	// Role di proyek (bukan role global): PM pengelola atau anggota ("staf").
	if in.Role != "pm" && in.Role != "staf" {
		return fiber.NewError(fiber.StatusBadRequest, "Role proyek harus pm atau staf")
	}

	ctx := c.UserContext()
	userIDs, err := h.lookupIDs(ctx, entUser, []string{in.UserID}, "User tidak ditemukan")
	if err != nil {
		return err
	}
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, $3)
			ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
			id, userIDs[0], in.Role); err != nil {
			return err
		}
		return ensurePM(c, tx, id)
	})
	if err != nil {
		return err
	}
	members, err := h.queryMembers(c, id)
	if err != nil {
		return err
	}
	return c.JSON(fiber.Map{"members": members})
}

// DELETE /projects/:id/members/:userId — PM proyek/Admin.
func (h *Handler) RemoveMember(c *fiber.Ctx) error {
	id, err := h.requireManage(c)
	if err != nil {
		return err
	}
	userID, err := h.paramID(c, "userId", entUser)
	if err != nil {
		return err
	}

	ctx := c.UserContext()
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx,
			`DELETE FROM project_members WHERE project_id = $1 AND user_id = $2`, id, userID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return fiber.NewError(fiber.StatusNotFound, "User bukan anggota proyek ini")
		}
		return ensurePM(c, tx, id)
	})
	if err != nil {
		return err
	}
	members, err := h.queryMembers(c, id)
	if err != nil {
		return err
	}
	return c.JSON(fiber.Map{"members": members})
}

func (h *Handler) requireManage(c *fiber.Ctx) (int64, error) {
	id, err := h.projectIDParam(c)
	if err != nil {
		return 0, err
	}
	access, err := h.loadAccess(c, id)
	if err != nil {
		return 0, err
	}
	if !access.CanManage() {
		return 0, fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau Admin yang bisa mengelola anggota")
	}
	return id, nil
}

// ensurePM: proyek wajib punya minimal satu PM supaya tetap ada yang bisa membuat & memverifikasi MoM.
// Dipanggil di dalam transaksi; kalau gagal, perubahan dibatalkan.
func ensurePM(c *fiber.Ctx, tx pgx.Tx, projectID int64) error {
	var n int
	if err := tx.QueryRow(c.UserContext(),
		`SELECT count(*) FROM project_members WHERE project_id = $1 AND role = 'pm'`, projectID).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		return fiber.NewError(fiber.StatusConflict, "Proyek harus punya minimal satu PM")
	}
	return nil
}
