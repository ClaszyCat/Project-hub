package handler

import (
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/dipa/project-hub/api/internal/middleware"
)

type GlobalHit struct {
	Kind        string     `json:"kind"` // project | mom | decision | action
	ID          string     `json:"id"`
	Title       string     `json:"title"`
	Subtitle    string     `json:"subtitle"`
	ProjectID   string     `json:"projectId"`
	ProjectName string     `json:"projectName"`
	MomID       *string    `json:"momId"`
	Date        *time.Time `json:"date"`
	Superseded  bool       `json:"superseded"`
}

// GET /search?q= — pencarian lintas proyek untuk palet Ctrl+K.
// Aturan akses sama dengan halaman lain: proyek hanya untuk anggotanya (Admin/PM/BOD melihat semua),
// MoM draf/review hanya untuk PM proyek/admin, keputusan & action hanya yang terverifikasi.
func (h *Handler) GlobalSearch(c *fiber.Ctx) error {
	q := strings.TrimSpace(c.Query("q"))
	if len([]rune(q)) > 200 {
		return fiber.NewError(fiber.StatusBadRequest, "Kata kunci terlalu panjang")
	}
	tsq := prefixQuery(q)
	if tsq == "" {
		return c.JSON(fiber.Map{"hits": []GlobalHit{}})
	}
	uid := middleware.UserID(c)
	admin := middleware.IsAdmin(c)

	rows, err := h.db.Query(c.UserContext(), `
		WITH q AS (SELECT to_tsquery('simple', $3) AS tsq),
		vis AS (
			SELECT p.id, p.uid, p.name, p.visibility,
			       ($4 OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = $1 AND m.role = 'pm')) AS manage
			FROM projects p
			WHERE `+visibleToUser+`
		)
		SELECT * FROM (
			-- Proyek: nama, klien, deskripsi
			(SELECT 'project', v.uid::text, v.name, COALESCE(cl.name, ''), v.uid::text, v.name, NULL::text, p.updated_at, false,
			        ts_rank(to_tsvector('simple', v.name || ' ' || COALESCE(cl.name, '') || ' ' || p.description), q.tsq) + 1
			 FROM vis v JOIN projects p ON p.id = v.id LEFT JOIN clients cl ON cl.id = p.client_id, q
			 WHERE to_tsvector('simple', v.name || ' ' || COALESCE(cl.name, '') || ' ' || p.description) @@ q.tsq
			 LIMIT 6)
			UNION ALL
			-- MoM: judul + isi versi terbaru
			(SELECT 'mom', mo.uid::text, mo.title, to_char(mo.meeting_date, 'DD Mon YYYY'), v.uid::text, v.name, mo.uid::text,
			        mo.meeting_date::timestamptz, false,
			        ts_rank(mv.search_tsv || to_tsvector('simple', mo.title), q.tsq) + 0.5
			 FROM moms mo JOIN vis v ON v.id = mo.project_id
			 JOIN mom_versions mv ON mv.mom_id = mo.id AND mv.version = mo.current_version, q
			 WHERE (v.manage OR mo.status = 'published')
			   AND (mv.search_tsv || to_tsvector('simple', mo.title)) @@ q.tsq
			 LIMIT 8)
			UNION ALL
			-- Keputusan & action item terverifikasi
			(SELECT CASE WHEN i.type = 'decision' THEN 'decision' ELSE 'action' END, i.uid::text, i.title,
			        COALESCE(NULLIF(i.reason, ''), mo.title), v.uid::text, v.name, mo.uid::text, i.verified_at,
			        EXISTS (SELECT 1 FROM mom_items n WHERE n.supersedes_id = i.id AND n.status = 'verified'),
			        ts_rank(i.search_tsv, q.tsq) * CASE WHEN i.type = 'decision' THEN 1.5 ELSE 1 END
			 FROM mom_items i JOIN moms mo ON mo.id = i.mom_id JOIN vis v ON v.id = i.project_id, q
			 WHERE i.status = 'verified' AND i.type IN ('decision', 'action') AND i.search_tsv @@ q.tsq
			 LIMIT 12)
		) r
		ORDER BY 10 DESC, 8 DESC NULLS LAST
		LIMIT 20`, uid, middleware.SeesAllProjects(c), tsq, admin)
	if err != nil {
		return err
	}
	defer rows.Close()
	hits := []GlobalHit{}
	for rows.Next() {
		var g GlobalHit
		var rank float32
		if err := rows.Scan(&g.Kind, &g.ID, &g.Title, &g.Subtitle, &g.ProjectID, &g.ProjectName, &g.MomID,
			&g.Date, &g.Superseded, &rank); err != nil {
			return err
		}
		hits = append(hits, g)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"hits": hits})
}
