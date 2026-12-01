package handler

import (
	"context"
	"errors"
	"log"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/dipa/project-hub/api/internal/config"
	"github.com/dipa/project-hub/api/internal/middleware"
)

type Handler struct {
	db  *pgxpool.Pool
	cfg config.Config // LLM_* di sini hanya default; Admin bisa menimpanya (lihat settings.go)
}

func New(db *pgxpool.Pool, cfg config.Config) *Handler {
	h := &Handler{db: db, cfg: cfg}
	middleware.LookupUser = h.lookupSessionUser
	return h
}

// lookupSessionUser dipakai middleware Auth di setiap request (status aktif, role terbaru,
// dan waktu ganti password terakhir). Satu query ringan lewat primary key.
func (h *Handler) lookupSessionUser(ctx context.Context, uid int64) (middleware.SessionUser, bool, error) {
	var u middleware.SessionUser
	err := h.db.QueryRow(ctx, `SELECT role, disabled_at IS NOT NULL, session_version FROM users WHERE id = $1`, uid).
		Scan(&u.Role, &u.Disabled, &u.SessionVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		return u, false, nil
	}
	return u, err == nil, err
}

func (h *Handler) Health(c *fiber.Ctx) error {
	if err := h.db.Ping(c.UserContext()); err != nil {
		return fiber.NewError(fiber.StatusServiceUnavailable, "Database tidak tersedia")
	}
	return c.JSON(fiber.Map{"status": "ok"})
}

// ErrorHandler membuat semua error berbentuk {"error": "..."}.
func ErrorHandler(c *fiber.Ctx, err error) error {
	code := fiber.StatusInternalServerError
	msg := "Terjadi kesalahan pada server"
	var fe *fiber.Error
	if errors.As(err, &fe) {
		code = fe.Code
		msg = fe.Message
	} else {
		log.Printf("error %s %s: %v", c.Method(), c.Path(), err)
	}
	return c.Status(code).JSON(fiber.Map{"error": msg})
}

// initials: "Rina Pratama" -> "RP"
func initials(name string) string {
	var b strings.Builder
	for i, part := range strings.Fields(name) {
		if i >= 2 {
			break
		}
		r := []rune(part)
		b.WriteString(strings.ToUpper(string(r[0])))
	}
	return b.String()
}
