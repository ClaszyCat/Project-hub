package handler

import (
	"errors"
	"log"
	"strings"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/dipa/project-hub/api/internal/ai"
	"github.com/dipa/project-hub/api/internal/config"
)

type Handler struct {
	db  *pgxpool.Pool
	cfg config.Config
	ai  *ai.Client // nil kalau LLM_BASE_URL kosong
}

func New(db *pgxpool.Pool, cfg config.Config) *Handler {
	h := &Handler{db: db, cfg: cfg}
	if cfg.LLMBaseURL != "" {
		h.ai = ai.New(cfg.LLMBaseURL, cfg.LLMAPIKey, cfg.LLMModel)
	}
	return h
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
