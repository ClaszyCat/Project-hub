package handler

import (
	"errors"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/dipa/project-hub/api/internal/middleware"
)

// Layanan kantor (Front End Dev, UI/UX Design, ...) dikelola Admin.
// Diarsipkan = tidak bisa dipilih untuk proyek, tapi tetap tampil di proyek lama.

type ServiceAdmin struct {
	ID           string     `json:"id"`
	Name         string     `json:"name"`
	SortOrder    int        `json:"sortOrder"`
	ArchivedAt   *time.Time `json:"archivedAt"`
	ProjectCount int64      `json:"projectCount"`
}

// GET /admin/services
func (h *Handler) AdminListServices(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	return h.respondServices(c)
}

func (h *Handler) respondServices(c *fiber.Ctx) error {
	rows, err := h.db.Query(c.UserContext(), `
		SELECT s.uid::text, s.name, s.sort_order, s.archived_at,
		       (SELECT count(*) FROM project_services ps WHERE ps.service_id = s.id)
		FROM services s
		ORDER BY (s.archived_at IS NOT NULL), s.sort_order, s.name`)
	if err != nil {
		return err
	}
	defer rows.Close()
	out := []ServiceAdmin{}
	for rows.Next() {
		var s ServiceAdmin
		if err := rows.Scan(&s.ID, &s.Name, &s.SortOrder, &s.ArchivedAt, &s.ProjectCount); err != nil {
			return err
		}
		out = append(out, s)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"services": out})
}

func serviceName(raw string) (string, error) {
	n := strings.Join(strings.Fields(raw), " ")
	if n == "" {
		return "", fiber.NewError(fiber.StatusBadRequest, "Nama layanan wajib diisi")
	}
	if len([]rune(n)) > 60 {
		return "", fiber.NewError(fiber.StatusBadRequest, "Nama layanan maksimal 60 karakter")
	}
	return n, nil
}

func isUniqueViolation(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "23505"
}

// POST /admin/services  {name}
func (h *Handler) AdminCreateService(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	var in struct {
		Name string `json:"name"`
	}
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	name, err := serviceName(in.Name)
	if err != nil {
		return err
	}
	_, err = h.db.Exec(c.UserContext(), `
		INSERT INTO services (name, sort_order)
		VALUES ($1, COALESCE((SELECT max(sort_order) FROM services WHERE archived_at IS NULL), 0) + 1)`, name)
	if isUniqueViolation(err) {
		return fiber.NewError(fiber.StatusConflict, "Layanan \""+name+"\" sudah ada")
	}
	if err != nil {
		return err
	}
	return h.respondServices(c)
}

// PATCH /admin/services/:id  {name?, archived?}
func (h *Handler) AdminUpdateService(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	id, err := h.paramID(c, "id", entService)
	if err != nil {
		return err
	}
	var in struct {
		Name     *string `json:"name"`
		Archived *bool   `json:"archived"`
	}
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	if in.Name != nil {
		n, err := serviceName(*in.Name)
		if err != nil {
			return err
		}
		in.Name = &n
	}
	tag, err := h.db.Exec(c.UserContext(), `
		UPDATE services SET
		  name        = COALESCE($2, name),
		  archived_at = CASE WHEN $3::boolean IS NULL THEN archived_at
		                     WHEN $3 THEN COALESCE(archived_at, now()) ELSE NULL END
		WHERE id = $1`, id, in.Name, in.Archived)
	if isUniqueViolation(err) {
		return fiber.NewError(fiber.StatusConflict, "Nama layanan sudah dipakai")
	}
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return fiber.NewError(fiber.StatusNotFound, "Layanan tidak ditemukan")
	}
	return h.respondServices(c)
}

// PUT /admin/services/order  {ids: [...]} — urutan tampil di form proyek.
func (h *Handler) AdminReorderServices(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	var in struct {
		IDs []string `json:"ids"`
	}
	if err := c.BodyParser(&in); err != nil || len(in.IDs) == 0 {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	ctx := c.UserContext()
	ids, err := h.lookupIDs(ctx, entService, in.IDs, "Ada layanan yang tidak dikenal")
	if err != nil {
		return err
	}
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		for i, id := range ids {
			if _, err := tx.Exec(ctx, `UPDATE services SET sort_order = $2 WHERE id = $1`, id, i+1); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	return h.respondServices(c)
}

// DELETE /admin/services/:id — hanya kalau belum pernah dipakai proyek; selain itu arsipkan.
func (h *Handler) AdminDeleteService(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	id, err := h.paramID(c, "id", entService)
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	var used int64
	if err := h.db.QueryRow(ctx, `SELECT count(*) FROM project_services WHERE service_id = $1`, id).Scan(&used); err != nil {
		return err
	}
	if used > 0 {
		return fiber.NewError(fiber.StatusConflict, "Layanan masih dipakai proyek. Arsipkan saja supaya tidak bisa dipilih lagi.")
	}
	tag, err := h.db.Exec(ctx, `DELETE FROM services WHERE id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return fiber.NewError(fiber.StatusNotFound, "Layanan tidak ditemukan")
	}
	return h.respondServices(c)
}
