package handler

import (
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/dipa/project-hub/api/internal/middleware"
)

type AIRun struct {
	CreatedAt     time.Time `json:"createdAt"`
	Model         string    `json:"model"`
	PromptVersion string    `json:"promptVersion"`
	LatencyMs     *int      `json:"latencyMs"`
	Error         *string   `json:"error"`
	Decisions     int       `json:"decisions"`
	Warnings      int       `json:"warnings"`
	MomID         string    `json:"momId"`
	MomTitle      string    `json:"momTitle"`
	MomVersion    int       `json:"momVersion"`
	ProjectID     string    `json:"projectId"`
	ProjectName   string    `json:"projectName"`
	By            string    `json:"by"`
}

type AIRunStats struct {
	Runs7d       int64      `json:"runs7d"`
	Failed7d     int64      `json:"failed7d"`
	AvgLatencyMs *int64     `json:"avgLatencyMs"` // rata-rata run sukses 7 hari
	MaxLatencyMs *int64     `json:"maxLatencyMs"`
	LastRunAt    *time.Time `json:"lastRunAt"`
	LastOK       *bool      `json:"lastOk"` // nil = belum pernah ada run
	LastError    *string    `json:"lastError"`
	LastErrorAt  *time.Time `json:"lastErrorAt"`
	TimeoutMs    int64      `json:"timeoutMs"`
	TotalRuns    int64      `json:"totalRuns"`
}

// GET /admin/ai/runs?failed=1 — riwayat analisis AI (50 terakhir) + statistik 7 hari.
func (h *Handler) AdminAIRuns(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	ctx := c.UserContext()
	onlyFailed := c.Query("failed") == "1"

	st := AIRunStats{TimeoutMs: analyzeTimeout.Milliseconds()}
	if err := h.db.QueryRow(ctx, `
		SELECT
		  count(*) FILTER (WHERE created_at > now() - interval '7 days'),
		  count(*) FILTER (WHERE created_at > now() - interval '7 days' AND error IS NOT NULL),
		  round(avg(latency_ms) FILTER (WHERE created_at > now() - interval '7 days' AND error IS NULL))::bigint,
		  max(latency_ms) FILTER (WHERE created_at > now() - interval '7 days' AND error IS NULL)::bigint,
		  max(created_at),
		  count(*)
		FROM ai_runs`).Scan(&st.Runs7d, &st.Failed7d, &st.AvgLatencyMs, &st.MaxLatencyMs, &st.LastRunAt, &st.TotalRuns); err != nil {
		return err
	}
	if st.TotalRuns > 0 {
		var lastErr *string
		if err := h.db.QueryRow(ctx, `SELECT error FROM ai_runs ORDER BY created_at DESC LIMIT 1`).Scan(&lastErr); err != nil {
			return err
		}
		ok := lastErr == nil
		st.LastOK = &ok
		_ = h.db.QueryRow(ctx, `SELECT error, created_at FROM ai_runs WHERE error IS NOT NULL ORDER BY created_at DESC LIMIT 1`).
			Scan(&st.LastError, &st.LastErrorAt)
	}

	rows, err := h.db.Query(ctx, `
		SELECT r.created_at, r.model, r.prompt_version, r.latency_ms, r.error,
		       COALESCE(jsonb_array_length(r.output->'decisions'), 0),
		       COALESCE(jsonb_array_length(r.warnings), 0),
		       m.uid::text, m.title, v.version, p.uid::text, p.name, COALESCE(u.name, '')
		FROM ai_runs r
		JOIN mom_versions v ON v.id = r.mom_version_id
		JOIN moms m ON m.id = v.mom_id
		JOIN projects p ON p.id = m.project_id
		LEFT JOIN users u ON u.id = r.created_by
		WHERE (NOT $1 OR r.error IS NOT NULL)
		ORDER BY r.created_at DESC
		LIMIT 50`, onlyFailed)
	if err != nil {
		return err
	}
	defer rows.Close()
	runs := []AIRun{}
	for rows.Next() {
		var r AIRun
		if err := rows.Scan(&r.CreatedAt, &r.Model, &r.PromptVersion, &r.LatencyMs, &r.Error, &r.Decisions, &r.Warnings,
			&r.MomID, &r.MomTitle, &r.MomVersion, &r.ProjectID, &r.ProjectName, &r.By); err != nil {
			return err
		}
		runs = append(runs, r)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"stats": st, "runs": runs})
}

type ServiceProject struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	Client     string    `json:"client"`
	Status     string    `json:"status"`
	Visibility string    `json:"visibility"`
	PM         *string   `json:"pm"`
	UpdatedAt  time.Time `json:"updatedAt"`
}

// GET /admin/services/:id/projects — proyek yang memakai layanan ini.
func (h *Handler) AdminServiceProjects(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	id, err := h.paramID(c, "id", entService)
	if err != nil {
		return err
	}
	rows, err := h.db.Query(c.UserContext(), `
		SELECT p.uid::text, p.name, COALESCE(cl.name, ''), p.status, p.visibility,
		       (SELECT u.name FROM project_members m JOIN users u ON u.id = m.user_id
		         WHERE m.project_id = p.id AND m.role = 'pm' ORDER BY m.added_at LIMIT 1),
		       p.updated_at
		FROM project_services ps
		JOIN projects p ON p.id = ps.project_id
		LEFT JOIN clients cl ON cl.id = p.client_id
		WHERE ps.service_id = $1
		ORDER BY (p.status = 'aktif') DESC, p.name`, id)
	if err != nil {
		return err
	}
	defer rows.Close()
	out := []ServiceProject{}
	for rows.Next() {
		var p ServiceProject
		if err := rows.Scan(&p.ID, &p.Name, &p.Client, &p.Status, &p.Visibility, &p.PM, &p.UpdatedAt); err != nil {
			return err
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"projects": out})
}

type ServiceCoverage struct {
	TotalProjects  int64            `json:"totalProjects"`
	WithoutService []ServiceProject `json:"withoutService"`
}

// GET /admin/services/coverage — proyek yang belum punya layanan sama sekali.
func (h *Handler) AdminServiceCoverage(c *fiber.Ctx) error {
	if !middleware.IsAdmin(c) {
		return fiber.NewError(fiber.StatusForbidden, "Hanya Admin")
	}
	ctx := c.UserContext()
	out := ServiceCoverage{WithoutService: []ServiceProject{}}
	if err := h.db.QueryRow(ctx, `SELECT count(*) FROM projects`).Scan(&out.TotalProjects); err != nil {
		return err
	}
	rows, err := h.db.Query(ctx, `
		SELECT p.uid::text, p.name, COALESCE(cl.name, ''), p.status, p.visibility,
		       (SELECT u.name FROM project_members m JOIN users u ON u.id = m.user_id
		         WHERE m.project_id = p.id AND m.role = 'pm' ORDER BY m.added_at LIMIT 1),
		       p.updated_at
		FROM projects p LEFT JOIN clients cl ON cl.id = p.client_id
		WHERE NOT EXISTS (SELECT 1 FROM project_services ps WHERE ps.project_id = p.id)
		ORDER BY p.name`)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var p ServiceProject
		if err := rows.Scan(&p.ID, &p.Name, &p.Client, &p.Status, &p.Visibility, &p.PM, &p.UpdatedAt); err != nil {
			return err
		}
		out.WithoutService = append(out.WithoutService, p)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(out)
}
