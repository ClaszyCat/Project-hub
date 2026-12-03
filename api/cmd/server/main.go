package main

import (
	"context"
	"log"
	"path/filepath"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/logger"
	"github.com/gofiber/fiber/v2/middleware/recover"

	"github.com/dipa/project-hub/api/internal/config"
	"github.com/dipa/project-hub/api/internal/db"
	"github.com/dipa/project-hub/api/internal/handler"
	"github.com/dipa/project-hub/api/internal/middleware"
)

func main() {
	cfg := config.Load()
	ctx := context.Background()

	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatal(err)
	}
	defer pool.Close()

	if err := db.Migrate(cfg.DatabaseURL); err != nil {
		log.Fatalf("migrasi gagal: %v", err)
	}

	app := fiber.New(fiber.Config{
		AppName:      "Project Hub API",
		ErrorHandler: handler.ErrorHandler,
		// Di belakang Cloudflare Tunnel: IP asli pengunjung ada di header ini (dipakai pembatas login).
		// Kosong = pakai IP koneksi. Jangan diisi kalau server bisa diakses langsung tanpa proxy.
		ProxyHeader: cfg.TrustProxyHeader,
	})
	app.Use(recover.New())
	app.Use(logger.New())

	h := handler.New(pool, cfg)
	if err := h.MigrateAttachmentsToDisk(ctx); err != nil {
		log.Fatalf("pindah lampiran ke disk gagal: %v", err)
	}
	auth := middleware.Auth(cfg.JWTSecret)

	api := app.Group("/api/v1")
	api.Get("/health", h.Health)

	// Auth
	// Maks 10 percobaan login per menit per IP, supaya password tidak bisa ditebak beruntun.
	api.Post("/auth/login", middleware.RateLimit(10, time.Minute, "Terlalu banyak percobaan login. Coba lagi 1 menit lagi."), h.Login)
	api.Post("/auth/logout", h.Logout)
	api.Get("/auth/me", auth, h.Me)

	// Profil
	api.Get("/me/profile", auth, h.GetMyProfile)
	api.Patch("/me/profile", auth, h.UpdateMyProfile)
	api.Put("/me/avatar", auth, h.UploadAvatar)
	api.Delete("/me/avatar", auth, h.DeleteAvatar)
	api.Put("/me/password", auth, h.ChangePassword)
	api.Get("/users/:id/avatar", auth, h.GetAvatar)
	api.Patch("/admin/users/:id/profile", auth, h.AdminUpdateProfile)

	// Proyek
	api.Get("/projects", auth, h.ListProjects)
	api.Get("/projects/:id", auth, h.GetProject)
	api.Post("/projects", auth, h.CreateProject)
	api.Patch("/projects/:id", auth, h.UpdateProject)
	api.Get("/lookups", auth, h.GetLookups)

	// Anggota
	api.Get("/users", auth, h.ListUsers)
	api.Get("/projects/:id/members", auth, h.ListMembers)
	api.Post("/projects/:id/members", auth, h.UpsertMember)
	api.Delete("/projects/:id/members/:userId", auth, h.RemoveMember)

	// MoM
	api.Get("/projects/:id/moms", auth, h.ListMoms)
	api.Post("/projects/:id/moms", auth, h.CreateMom)
	api.Get("/moms/:id", auth, h.GetMom)
	api.Put("/moms/:id", auth, h.UpdateMom)
	api.Delete("/moms/:id", auth, h.DeleteMom)
	api.Get("/moms/:id/attachments", auth, h.ListAttachments)
	api.Post("/moms/:id/attachments", auth, h.UploadAttachment)
	api.Get("/attachments/:id", auth, h.GetAttachment)
	api.Delete("/attachments/:id", auth, h.DeleteAttachment)
	api.Post("/moms/:id/analyze", auth, h.AnalyzeMom)
	api.Get("/moms/:id/analysis", auth, h.GetMomAnalysis)
	api.Post("/moms/:id/items", auth, h.CreateMomItem)
	api.Patch("/mom-items/:id", auth, h.PatchMomItem)
	api.Post("/moms/:id/publish", auth, h.PublishMom)

	// Admin
	api.Get("/admin/overview", auth, h.AdminOverview)
	api.Get("/admin/users", auth, h.AdminListUsers)
	api.Post("/admin/users", auth, h.AdminCreateUser)
	api.Patch("/admin/users/:id", auth, h.AdminUpdateUser)
	api.Post("/admin/users/:id/reset-password", auth, h.AdminResetPassword)
	api.Get("/admin/services", auth, h.AdminListServices)
	api.Get("/admin/services/coverage", auth, h.AdminServiceCoverage)
	api.Get("/admin/services/:id/projects", auth, h.AdminServiceProjects)
	api.Get("/admin/ai/runs", auth, h.AdminAIRuns)
	api.Post("/admin/services", auth, h.AdminCreateService)
	api.Put("/admin/services/order", auth, h.AdminReorderServices)
	api.Patch("/admin/services/:id", auth, h.AdminUpdateService)
	api.Delete("/admin/services/:id", auth, h.AdminDeleteService)
	api.Get("/admin/settings/llm", auth, h.GetLLMSettings)
	api.Put("/admin/settings/llm", auth, h.PutLLMSettings)
	api.Post("/admin/settings/llm/models", auth, h.TestLLMSettings)

	// Pencarian global (palet Ctrl+K)
	api.Get("/search", auth, h.GlobalSearch)

	// Decision History, search, action item, link
	api.Get("/projects/:id/decisions", auth, h.ListDecisions)
	api.Get("/projects/:id/search", auth, h.SearchProjectMoms)
	api.Get("/projects/:id/actions", auth, h.ListActions)
	api.Patch("/mom-items/:id/done", auth, h.SetActionDone)
	api.Post("/projects/:id/links", auth, h.CreateLink)
	api.Delete("/links/:id", auth, h.DeleteLink)

	// Production: Fiber sekaligus menyajikan hasil build React (SPA).
	if cfg.StaticDir != "" {
		app.Static("/", cfg.StaticDir)
		app.Get("/*", func(c *fiber.Ctx) error {
			return c.SendFile(filepath.Join(cfg.StaticDir, "index.html"))
		})
	}

	log.Printf("Project Hub API jalan di :%s", cfg.Port)
	log.Fatal(app.Listen(":" + cfg.Port))
}
