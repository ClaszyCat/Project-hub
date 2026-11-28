package handler

import (
	"context"
	"errors"
	"regexp"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"
)

// ID publik (URL & JSON) selalu UUID dari kolom uid. id integer hanya untuk relasi di DB.
// Helper di file ini menerjemahkan UUID dari request menjadi id integer internal.

var uuidRe = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func isUUID(s string) bool { return uuidRe.MatchString(s) }

// Nama tabel tidak pernah dari input user; hanya konstanta di bawah.
type entity struct {
	table    string
	notFound string
}

var (
	entProject = entity{"projects", "Proyek tidak ditemukan"}
	entMom     = entity{"moms", "MoM tidak ditemukan"}
	entItem    = entity{"mom_items", "Item tidak ditemukan"}
	entLink    = entity{"document_links", "Link tidak ditemukan"}
	entService = entity{"services", "Layanan tidak ditemukan"}
	entUser    = entity{"users", "User tidak ditemukan"}
)

// lookupID: UUID -> id integer. UUID tidak valid atau tidak ada -> 404 (tidak membocorkan bedanya).
func (h *Handler) lookupID(ctx context.Context, e entity, uid string) (int64, error) {
	uid = strings.TrimSpace(uid)
	if !isUUID(uid) {
		return 0, fiber.NewError(fiber.StatusNotFound, e.notFound)
	}
	var id int64
	err := h.db.QueryRow(ctx, `SELECT id FROM `+e.table+` WHERE uid = $1`, uid).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, fiber.NewError(fiber.StatusNotFound, e.notFound)
	}
	return id, err
}

// lookupIDs: banyak UUID sekaligus, urutan dipertahankan. Ada yang tidak dikenal -> 400.
func (h *Handler) lookupIDs(ctx context.Context, e entity, uids []string, badMsg string) ([]int64, error) {
	if len(uids) == 0 {
		return []int64{}, nil
	}
	for _, u := range uids {
		if !isUUID(u) {
			return nil, fiber.NewError(fiber.StatusBadRequest, badMsg)
		}
	}
	rows, err := h.db.Query(ctx, `
		SELECT t.id FROM unnest($1::uuid[]) WITH ORDINALITY AS x(uid, ord)
		JOIN `+e.table+` t ON t.uid = x.uid ORDER BY x.ord`, uids)
	if err != nil {
		return nil, err
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, err
	}
	if len(ids) != len(uids) {
		return nil, fiber.NewError(fiber.StatusBadRequest, badMsg)
	}
	return ids, nil
}

func (h *Handler) paramID(c *fiber.Ctx, name string, e entity) (int64, error) {
	return h.lookupID(c.UserContext(), e, c.Params(name))
}

func (h *Handler) projectIDParam(c *fiber.Ctx) (int64, error) { return h.paramID(c, "id", entProject) }
func (h *Handler) momIDParam(c *fiber.Ctx) (int64, error)     { return h.paramID(c, "id", entMom) }
