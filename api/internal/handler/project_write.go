package handler

import (
	"context"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"

	"github.com/dipa/project-hub/api/internal/middleware"
)

type Lookups struct {
	Clients  []string `json:"clients"`
	Services []string `json:"services"`
}

// GET /lookups — pilihan untuk form proyek.
func (h *Handler) GetLookups(c *fiber.Ctx) error {
	ctx := c.UserContext()
	out := Lookups{Clients: []string{}, Services: []string{}}
	if err := h.db.QueryRow(ctx, `
		SELECT COALESCE((SELECT array_agg(name ORDER BY name) FROM clients), '{}'::text[]),
		       COALESCE((SELECT array_agg(name ORDER BY sort_order, name) FROM services WHERE archived_at IS NULL), '{}'::text[])`,
	).Scan(&out.Clients, &out.Services); err != nil {
		return err
	}
	return c.JSON(out)
}

// Semua field pointer: nil = tidak diubah (PATCH). POST mewajibkan name & client.
type projectInput struct {
	Name        *string   `json:"name"`
	Client      *string   `json:"client"`
	Description *string   `json:"description"`
	Status      *string   `json:"status"`
	Visibility  *string   `json:"visibility"`
	Services    *[]string `json:"services"`
}

func (in *projectInput) normalize() error {
	trim := func(p *string) {
		if p != nil {
			*p = strings.TrimSpace(*p)
		}
	}
	trim(in.Name)
	trim(in.Client)
	trim(in.Description)
	if in.Name != nil && *in.Name == "" {
		return fiber.NewError(fiber.StatusBadRequest, "Nama proyek wajib diisi")
	}
	if in.Client != nil && len([]rune(*in.Client)) > 120 {
		return fiber.NewError(fiber.StatusBadRequest, "Nama client terlalu panjang")
	}
	if in.Status != nil && *in.Status != "aktif" && *in.Status != "selesai" && *in.Status != "ditunda" {
		return fiber.NewError(fiber.StatusBadRequest, "Status tidak valid")
	}
	if in.Visibility != nil && *in.Visibility != "internal" && *in.Visibility != "restricted" && *in.Visibility != "client" {
		return fiber.NewError(fiber.StatusBadRequest, "Visibilitas tidak valid")
	}
	return nil
}

// POST /projects — admin atau user dengan role global pm. Pembuat jadi PM proyek.
func (h *Handler) CreateProject(c *fiber.Ctx) error {
	role := middleware.Role(c)
	if role != "admin" && role != "pm" {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin atau PM yang bisa membuat proyek")
	}
	var in projectInput
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	if in.Name == nil {
		return fiber.NewError(fiber.StatusBadRequest, "Nama proyek wajib diisi")
	}
	if err := in.normalize(); err != nil {
		return err
	}
	vis := "internal"
	if in.Visibility != nil {
		vis = *in.Visibility
	}
	client := ""
	if in.Client != nil {
		client = *in.Client
	}
	// Klien hanya untuk proyek bervisibilitas client (wajib di sana, diabaikan di lainnya).
	if vis == "client" && client == "" {
		return fiber.NewError(fiber.StatusBadRequest, "Nama client wajib diisi untuk proyek Client")
	}
	str := func(p *string, def string) string {
		if p == nil {
			return def
		}
		return *p
	}

	ctx := c.UserContext()
	uid := middleware.UserID(c)
	var id int64
	var pubID string
	err := pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		var clientID *int64
		if vis == "client" {
			cid, err := upsertClient(ctx, tx, client)
			if err != nil {
				return err
			}
			clientID = &cid
		}
		if err := tx.QueryRow(ctx, `
			INSERT INTO projects (client_id, name, description, status, visibility, created_by)
			VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, uid::text`,
			clientID, *in.Name, str(in.Description, ""), str(in.Status, "aktif"),
			vis, uid,
		).Scan(&id, &pubID); err != nil {
			return err
		}
		if in.Services != nil {
			if err := setServices(ctx, tx, id, *in.Services, nil); err != nil {
				return err
			}
		}
		_, err := tx.Exec(ctx,
			`INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, 'pm')`, id, uid)
		return err
	})
	if err != nil {
		return err
	}
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{"id": pubID})
}

// PATCH /projects/:id — PM proyek atau Admin.
func (h *Handler) UpdateProject(c *fiber.Ctx) error {
	id, err := h.projectIDParam(c)
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, id)
	if err != nil {
		return err
	}
	if !access.CanManage() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau Admin yang bisa mengedit proyek")
	}
	var in projectInput
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	if err := in.normalize(); err != nil {
		return err
	}

	ctx := c.UserContext()
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		// Klien wajib untuk proyek Client. Proyek lain: klien lama dibiarkan (tidak ditampilkan), tidak dihapus.
		vis := access.Visibility
		if in.Visibility != nil {
			vis = *in.Visibility
		}
		var clientID *int64
		if vis == "client" {
			if in.Client != nil && *in.Client != "" {
				cid, err := upsertClient(ctx, tx, *in.Client)
				if err != nil {
					return err
				}
				clientID = &cid
			} else {
				var has bool
				if err := tx.QueryRow(ctx, `SELECT client_id IS NOT NULL FROM projects WHERE id = $1`, id).Scan(&has); err != nil {
					return err
				}
				if !has || in.Client != nil {
					return fiber.NewError(fiber.StatusBadRequest, "Nama client wajib diisi untuk proyek Client")
				}
			}
		}
		if _, err := tx.Exec(ctx, `
			UPDATE projects SET
			  name        = COALESCE($2, name),
			  client_id   = COALESCE($3, client_id),
			  description = COALESCE($4, description),
			  status      = COALESCE($5, status),
			  visibility  = COALESCE($6, visibility),
			  updated_at  = now()
			WHERE id = $1`,
			id, in.Name, clientID, in.Description, in.Status, in.Visibility); err != nil {
			return err
		}
		if in.Services != nil {
			var old []string
			if err := tx.QueryRow(ctx, `
				SELECT COALESCE(array_agg(s.name), '{}'::text[]) FROM project_services ps
				JOIN services s ON s.id = ps.service_id WHERE ps.project_id = $1`, id).Scan(&old); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `DELETE FROM project_services WHERE project_id = $1`, id); err != nil {
				return err
			}
			return setServices(ctx, tx, id, *in.Services, old)
		}
		return nil
	})
	if err != nil {
		return err
	}
	var pubID string
	if err := h.db.QueryRow(ctx, `SELECT uid::text FROM projects WHERE id = $1`, id).Scan(&pubID); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"id": pubID})
}

func upsertClient(ctx context.Context, tx pgx.Tx, name string) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `
		INSERT INTO clients (name) VALUES ($1)
		ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
		RETURNING id`, name).Scan(&id)
	return id, err
}

// setServices: nama layanan harus sudah ada di tabel services.
// Layanan yang diarsipkan hanya boleh tetap ada kalau proyek sudah memakainya (keep), bukan dipilih baru.
func setServices(ctx context.Context, tx pgx.Tx, projectID int64, names []string, keep []string) error {
	if len(names) == 0 {
		return nil
	}
	tag, err := tx.Exec(ctx, `
		INSERT INTO project_services (project_id, service_id)
		SELECT $1, s.id FROM services s
		WHERE s.name = ANY($2) AND (s.archived_at IS NULL OR s.name = ANY($3))
		ON CONFLICT DO NOTHING`, projectID, names, keep)
	if err != nil {
		return err
	}
	unique := map[string]bool{}
	for _, n := range names {
		unique[n] = true
	}
	if tag.RowsAffected() != int64(len(unique)) {
		return fiber.NewError(fiber.StatusBadRequest, "Ada layanan yang tidak dikenal atau sudah diarsipkan")
	}
	return nil
}
