package handler

import (
	"context"
	"errors"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"

	"github.com/dipa/project-hub/api/internal/ai"
	"github.com/dipa/project-hub/api/internal/middleware"
)

// Kunci di tabel app_settings. Nilai DB mengalahkan .env.
const (
	setLLMBaseURL = "llm_base_url"
	setLLMAPIKey  = "llm_api_key"
	setLLMModel   = "llm_model"
)

type llmSettings struct {
	BaseURL string
	APIKey  string
	Model   string
	Source  string // "database" | "env" | ""
}

// llmConfig: setting LLM efektif (DB dulu, lalu .env).
func (h *Handler) llmConfig(ctx context.Context) (llmSettings, error) {
	s := llmSettings{BaseURL: h.cfg.LLMBaseURL, APIKey: h.cfg.LLMAPIKey, Model: h.cfg.LLMModel}
	if s.BaseURL != "" {
		s.Source = "env"
	}
	rows, err := h.db.Query(ctx, `SELECT key, value FROM app_settings WHERE key = ANY($1)`,
		[]string{setLLMBaseURL, setLLMAPIKey, setLLMModel})
	if err != nil {
		return s, err
	}
	defer rows.Close()
	db := map[string]string{}
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			return s, err
		}
		db[k] = v
	}
	if err := rows.Err(); err != nil {
		return s, err
	}
	// Base URL dari DB menentukan sumber; key & model ikut DB supaya tidak campur dengan .env.
	if v, ok := db[setLLMBaseURL]; ok && v != "" {
		s = llmSettings{BaseURL: v, APIKey: db[setLLMAPIKey], Model: db[setLLMModel], Source: "database"}
	}
	return s, nil
}

// aiClient membuat client dari setting efektif. Dibuat per permintaan (murah),
// jadi perubahan setting Admin langsung berlaku tanpa restart.
func (h *Handler) aiClient(ctx context.Context) (*ai.Client, error) {
	s, err := h.llmConfig(ctx)
	if err != nil {
		return nil, err
	}
	if s.BaseURL == "" {
		return nil, nil
	}
	return ai.New(s.BaseURL, s.APIKey, s.Model), nil
}

type LLMSettingsView struct {
	BaseURL    string     `json:"baseUrl"`
	Model      string     `json:"model"` // kosong = otomatis
	HasAPIKey  bool       `json:"hasApiKey"`
	APIKeyHint string     `json:"apiKeyHint"` // 4 karakter terakhir
	Source     string     `json:"source"`
	UpdatedBy  *string    `json:"updatedBy"`
	UpdatedAt  *time.Time `json:"updatedAt"`
	Note       string     `json:"note,omitempty"`
}

// GET /admin/settings/llm
func (h *Handler) GetLLMSettings(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	v, err := h.llmSettingsView(c.UserContext())
	if err != nil {
		return err
	}
	return c.JSON(v)
}

func (h *Handler) llmSettingsView(ctx context.Context) (*LLMSettingsView, error) {
	s, err := h.llmConfig(ctx)
	if err != nil {
		return nil, err
	}
	v := &LLMSettingsView{BaseURL: s.BaseURL, Model: s.Model, HasAPIKey: s.APIKey != "", Source: s.Source}
	if n := len(s.APIKey); n > 4 {
		v.APIKeyHint = s.APIKey[n-4:]
	}
	if s.Source == "database" {
		err := h.db.QueryRow(ctx, `
			SELECT u.name, a.updated_at FROM app_settings a LEFT JOIN users u ON u.id = a.updated_by
			WHERE a.key = $1`, setLLMBaseURL).Scan(&v.UpdatedBy, &v.UpdatedAt)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
	}
	return v, nil
}

type llmSettingsInput struct {
	BaseURL string `json:"baseUrl"`
	Model   string `json:"model"`
	// APIKey nil = tidak diubah; "" = hapus key.
	APIKey *string `json:"apiKey"`
}

// normalizeBaseURL: rapikan URL dan, kalau API jalan di Docker, ganti localhost dengan
// host.docker.internal (localhost di dalam container = container itu sendiri).
func normalizeBaseURL(raw string) (string, string, error) {
	s := strings.TrimRight(strings.TrimSpace(raw), "/")
	if s == "" || s == "mock" {
		return s, "", nil
	}
	u, err := url.Parse(s)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return "", "", fiber.NewError(fiber.StatusBadRequest, "Base URL harus diawali http:// atau https://")
	}
	note := ""
	host := u.Hostname()
	if inDocker() && (host == "localhost" || host == "127.0.0.1") {
		if p := u.Port(); p != "" {
			u.Host = "host.docker.internal:" + p
		} else {
			u.Host = "host.docker.internal"
		}
		note = "API berjalan di Docker, jadi " + host + " diganti host.docker.internal."
	}
	return u.String(), note, nil
}

func inDocker() bool {
	_, err := os.Stat("/.dockerenv")
	return err == nil
}

// PUT /admin/settings/llm — simpan. Base URL kosong = kembali ke .env.
func (h *Handler) PutLLMSettings(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	var in llmSettingsInput
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	base, note, err := normalizeBaseURL(in.BaseURL)
	if err != nil {
		return err
	}
	ctx := c.UserContext()
	uid := middleware.UserID(c)
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		if base == "" {
			_, err := tx.Exec(ctx, `DELETE FROM app_settings WHERE key = ANY($1)`,
				[]string{setLLMBaseURL, setLLMAPIKey, setLLMModel})
			return err
		}
		upsert := func(k, v string) error {
			_, err := tx.Exec(ctx, `
				INSERT INTO app_settings (key, value, updated_by) VALUES ($1, $2, $3)
				ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
				k, v, uid)
			return err
		}
		if err := upsert(setLLMBaseURL, base); err != nil {
			return err
		}
		if err := upsert(setLLMModel, strings.TrimSpace(in.Model)); err != nil {
			return err
		}
		if in.APIKey != nil {
			return upsert(setLLMAPIKey, strings.TrimSpace(*in.APIKey))
		}
		// Belum pernah disimpan di DB: pastikan baris key ada (kosong), supaya tidak campur dengan .env.
		_, err := tx.Exec(ctx, `
			INSERT INTO app_settings (key, value, updated_by) VALUES ($1, '', $2) ON CONFLICT (key) DO NOTHING`,
			setLLMAPIKey, uid)
		return err
	})
	if err != nil {
		return err
	}
	v, err := h.llmSettingsView(ctx)
	if err != nil {
		return err
	}
	v.Note = note
	return c.JSON(v)
}

type llmTestInput struct {
	BaseURL string  `json:"baseUrl"`
	APIKey  *string `json:"apiKey"` // nil = pakai key tersimpan
}

// POST /admin/settings/llm/models — tes koneksi + daftar model, sebelum disimpan.
func (h *Handler) TestLLMSettings(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	var in llmTestInput
	if err := c.BodyParser(&in); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	base, note, err := normalizeBaseURL(in.BaseURL)
	if err != nil {
		return err
	}
	if base == "" {
		return fiber.NewError(fiber.StatusBadRequest, "Isi Base URL dulu")
	}
	ctx := c.UserContext()
	key := ""
	if in.APIKey != nil {
		key = *in.APIKey
	} else if s, err := h.llmConfig(ctx); err == nil {
		key = s.APIKey
	}
	tctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	models, err := ai.New(base, key, "").ListModels(tctx)
	if err != nil {
		return fiber.NewError(fiber.StatusBadGateway, err.Error())
	}
	return c.JSON(fiber.Map{"baseUrl": base, "models": models, "note": note})
}
