package handler

import (
	"strings"

	"github.com/gofiber/fiber/v2"
)

type MomHit struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	MeetingDate string `json:"meetingDate"`
	Status      string `json:"status"`
	Snippet     string `json:"snippet"` // kata cocok diapit \x01 ... \x02 (bukan HTML)
}

// GET /projects/:id/search?q= — cari kata kunci di judul + isi MoM (versi terbaru) satu proyek.
// Aturan akses sama dengan daftar MoM: draf/review hanya terlihat oleh PM proyek/admin.
func (h *Handler) SearchProjectMoms(c *fiber.Ctx) error {
	id, err := h.projectIDParam(c)
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, id)
	if err != nil {
		return err
	}
	q := strings.TrimSpace(c.Query("q"))
	if len([]rune(q)) > 200 {
		return fiber.NewError(fiber.StatusBadRequest, "Kata kunci terlalu panjang")
	}
	tsq := prefixQuery(q)
	if tsq == "" {
		return c.JSON(fiber.Map{"hits": []MomHit{}})
	}
	rows, err := h.db.Query(c.UserContext(), `
		WITH q AS (SELECT to_tsquery('simple', $3) AS tsq)
		SELECT m.uid::text, m.title, to_char(m.meeting_date, 'YYYY-MM-DD'), m.status,
		       ts_headline('simple', v.note || ' ' || v.transcript, q.tsq,
		                   'StartSel=' || chr(1) || ', StopSel=' || chr(2) || ', MaxFragments=2, MaxWords=24, MinWords=8, FragmentDelimiter=" … "')
		FROM moms m
		JOIN mom_versions v ON v.mom_id = m.id AND v.version = m.current_version, q
		WHERE m.project_id = $1 AND ($2 OR m.status = 'published')
		  AND (v.search_tsv || to_tsvector('simple', m.title)) @@ q.tsq
		ORDER BY ts_rank(v.search_tsv || to_tsvector('simple', m.title), q.tsq) DESC, m.meeting_date DESC
		LIMIT 30`, id, access.CanManage(), tsq)
	if err != nil {
		return err
	}
	defer rows.Close()
	hits := []MomHit{}
	for rows.Next() {
		var m MomHit
		if err := rows.Scan(&m.ID, &m.Title, &m.MeetingDate, &m.Status, &m.Snippet); err != nil {
			return err
		}
		hits = append(hits, m)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return c.JSON(fiber.Map{"hits": hits})
}
