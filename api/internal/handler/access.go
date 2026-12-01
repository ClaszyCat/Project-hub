package handler

import (
	"errors"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"

	"github.com/dipa/project-hub/api/internal/middleware"
)

// Aturan akses (satu tempat, dipakai semua handler proyek):
//   - Bisa baca      : admin, proyek internal, atau anggota proyek
//   - Bisa kelola MoM: admin, atau anggota dengan role "pm"
//   - Bisa kontribusi: anggota proyek (komentar, link, centang action item)
type projectAccess struct {
	Visibility string
	MyRole     *string // nil kalau bukan anggota
	IsAdmin    bool
	SeesAll    bool // role global admin/pm/bod
}

// CanRead: hanya yang di-assign ke proyek, kecuali Admin, PM, dan BOD (lihat semua).
// Visibilitas (internal/restricted/client) tidak lagi membuka proyek untuk semua karyawan.
func (a projectAccess) CanRead() bool {
	return a.IsAdmin || a.SeesAll || a.MyRole != nil
}

func (a projectAccess) CanManage() bool {
	return a.IsAdmin || (a.MyRole != nil && *a.MyRole == "pm")
}

func (a projectAccess) CanContribute() bool {
	return a.IsAdmin || a.MyRole != nil
}

// loadAccess mengembalikan 404 kalau proyek tidak ada ATAU user tidak boleh
// membacanya (supaya keberadaan proyek restricted tidak bocor).
func (h *Handler) loadAccess(c *fiber.Ctx, projectID int64) (projectAccess, error) {
	a := projectAccess{IsAdmin: middleware.IsAdmin(c), SeesAll: middleware.SeesAllProjects(c)}
	err := h.db.QueryRow(c.UserContext(), `
		SELECT p.visibility,
		       (SELECT m.role FROM project_members m WHERE m.project_id = p.id AND m.user_id = $2)
		FROM projects p WHERE p.id = $1`,
		projectID, middleware.UserID(c),
	).Scan(&a.Visibility, &a.MyRole)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, fiber.NewError(fiber.StatusNotFound, "Proyek tidak ditemukan")
	}
	if err != nil {
		return a, err
	}
	if !a.CanRead() {
		return a, fiber.NewError(fiber.StatusNotFound, "Proyek tidak ditemukan")
	}
	return a, nil
}
