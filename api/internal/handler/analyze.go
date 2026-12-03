package handler

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"
	"unicode"

	"github.com/gofiber/fiber/v2"
	"github.com/jackc/pgx/v5"

	"github.com/dipa/project-hub/api/internal/ai"
	"github.com/dipa/project-hub/api/internal/middleware"
)

const (
	// Satu analisis menghasilkan judul, Scope of Work, keputusan, catatan, dan kutipan sekaligus;
	// transkrip panjang bisa butuh lebih dari 30 detik.
	analyzeTimeout    = 90 * time.Second
	pastDecisionLimit = 30
)

type MomItem struct {
	ID           string     `json:"id"`
	Type         string     `json:"type"` // decision | reference | task (saran Scope of Work dari AI)
	Title        string     `json:"title"`
	Reason       string     `json:"reason"`
	URL          string     `json:"url"`
	Status       string     `json:"status"` // suggested | approved | verified | rejected
	Source       string     `json:"source"` // ai | manual
	SupersedesID *string    `json:"supersedesId"`
	Supersedes   *string    `json:"supersedes"` // judul keputusan lama
	VerifiedBy   *string    `json:"verifiedBy"`
	VerifiedAt   *time.Time `json:"verifiedAt"`
	Quote        string     `json:"quote"` // kutipan transkrip dasar saran AI ("" kalau tidak ada)
	// Hanya untuk task: PIC (anggota proyek atau nama tamu) dan tenggat
	AssigneeID   *string `json:"assigneeId,omitempty"`
	AssigneeName string  `json:"assigneeName,omitempty"`
	DueDate      *string `json:"dueDate,omitempty"`
	// Saran yang perlu perhatian khusus, mis. "missing_from_mom" (task dibahas di transkrip, belum di Scope of Work)
	Attention *string `json:"attention"`
}

type AIRunInfo struct {
	Model         string    `json:"model"`
	PromptVersion string    `json:"promptVersion"`
	Error         *string   `json:"error"`
	LatencyMs     int       `json:"latencyMs"`
	CreatedAt     time.Time `json:"createdAt"`
	Version       int       `json:"version"` // versi MoM yang dianalisis
}

type PastDecisionOption struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	MomTitle string `json:"momTitle"`
}

// Extracted: data yang dibaca langsung dari transkrip (tanpa AI), ikut dimasukkan ke form.
type Extracted struct {
	MeetingDate  string             `json:"meetingDate"` // "" kalau tidak terbaca
	FathomURL    string             `json:"fathomUrl"`
	Participants []draftParticipant `json:"participants"`
}

type MomAnalysis struct {
	// Saran judul MoM dari analisis terakhir yang berhasil ("" kalau belum ada)
	SuggestedTitle string       `json:"suggestedTitle"`
	Extracted      Extracted    `json:"extracted"`
	Items          []MomItem    `json:"items"`
	Warnings       []ai.Warning `json:"warnings"`
	LastRun        *AIRunInfo   `json:"lastRun"`
	// Pilihan "menggantikan keputusan" saat PM mengedit/menambah keputusan.
	PastDecisions []PastDecisionOption `json:"pastDecisions"`
}

// GET /moms/:id/analysis — hasil analisis terakhir + item review. PM proyek/Admin.
func (h *Handler) GetMomAnalysis(c *fiber.Ctx) error {
	momID, err := h.momIDParam(c)
	if err != nil {
		return err
	}
	ref, err := h.loadMom(c, momID)
	if err != nil {
		return err
	}
	if !ref.access.CanManage() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau Admin yang bisa melihat hasil analisis")
	}
	a, err := h.queryAnalysis(c.UserContext(), momID)
	if err != nil {
		return err
	}
	return c.JSON(a)
}

// POST /moms/:id/analyze — panggil LLM, simpan ke ai_runs, ganti saran AI yang belum direview.
func (h *Handler) AnalyzeMom(c *fiber.Ctx) error {
	momID, err := h.momIDParam(c)
	if err != nil {
		return err
	}
	ref, err := h.loadMom(c, momID)
	if err != nil {
		return err
	}
	if !ref.access.CanManage() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau Admin yang bisa menjalankan analisis")
	}
	ctx := c.UserContext()
	client, err := h.aiClient(ctx)
	if err != nil {
		return err
	}
	if client == nil {
		return fiber.NewError(fiber.StatusServiceUnavailable, "AI belum dikonfigurasi. Admin bisa mengaturnya di menu Pengaturan.")
	}

	in, versionID, err := h.buildAIInput(ctx, momID, ref.projectID)
	if err != nil {
		return err
	}
	if in.Note == "" && in.Transcript == "" {
		return fiber.NewError(fiber.StatusBadRequest, "Tempel transkrip Fathom atau isi Catatan dulu sebelum analisis")
	}
	members, err := h.projectMembers(ctx, ref.projectID)
	if err != nil {
		return err
	}
	memberNames := make([]string, len(members))
	memberIDs := make([]int64, len(members))
	for i, m := range members {
		memberNames[i], memberIDs[i] = m.name, m.id
	}
	in.Members = memberNames

	aiCtx, cancel := context.WithTimeout(ctx, analyzeTimeout)
	defer cancel()
	start := time.Now()
	out, model, raw, aiErr := client.Analyze(aiCtx, in)
	latency := int(time.Since(start).Milliseconds())
	uid := middleware.UserID(c)

	if aiErr != nil {
		msg := aiErr.Error()
		switch {
		case errors.Is(aiCtx.Err(), context.DeadlineExceeded):
			msg = fmt.Sprintf("AI tidak merespons dalam %d detik", int(analyzeTimeout.Seconds()))
		case strings.Contains(msg, "HTTP 401"), strings.Contains(msg, "HTTP 403"):
			msg = "server AI menolak API key (kosong atau salah). Admin bisa memperbaikinya di Pengaturan"
		}
		log.Printf("analyze mom %d gagal (model %q): %v", momID, model, aiErr)
		if model == "" {
			model = "unknown"
		}
		var rawJSON any
		if raw != "" {
			rawJSON = map[string]string{"raw": raw}
		}
		if _, err := h.db.Exec(ctx, `
			INSERT INTO ai_runs (mom_version_id, model, prompt_version, output, error, latency_ms, created_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7)`,
			versionID, model, ai.PromptVersion, rawJSON, msg, latency, uid); err != nil {
			return err
		}
		return fiber.NewError(fiber.StatusBadGateway,
			"Analisis AI gagal: "+msg+". Coba lagi, atau tambahkan keputusan secara manual.")
	}

	warnings := computeWarnings(in, out)
	err = pgx.BeginFunc(ctx, h.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			INSERT INTO ai_runs (mom_version_id, model, prompt_version, output, warnings, latency_ms, created_by)
			VALUES ($1, $2, $3, $4, $5, $6, $7)`,
			versionID, model, ai.PromptVersion, out, warnings, latency, uid); err != nil {
			return err
		}
		// Analisis ulang menggantikan saran AI yang belum direview.
		// Item yang sudah disetujui/ditolak/ditambah manual tidak disentuh.
		if _, err := tx.Exec(ctx, `
			DELETE FROM mom_items WHERE mom_id = $1 AND source = 'ai' AND status = 'suggested'`, momID); err != nil {
			return err
		}
		// Saran yang sama dengan item yang sudah direview (judul/URL sama) dilewati,
		// supaya PM tidak mereview hal yang sama dua kali.
		for _, d := range out.Decisions {
			if _, err := tx.Exec(ctx, `
				INSERT INTO mom_items (mom_id, mom_version_id, project_id, type, title, reason, supersedes_id, source, quote)
				SELECT $1, $2, $3, 'decision', $4, NULLIF($5, ''), $6, 'ai', NULLIF($7, '')
				WHERE NOT EXISTS (SELECT 1 FROM mom_items WHERE mom_id = $1 AND type = 'decision'
				                  AND lower(title) = lower($4))`,
				momID, versionID, ref.projectID, d.Title, d.Reason, d.ConflictsWithID, d.Quote); err != nil {
				return err
			}
		}
		// Task yang juga disebut AI sebagai "terlewat" ditandai attention (tampil di Perlu perhatian),
		// dan peringatannya tidak dibuat jadi saran kedua.
		usedWarn := map[int]bool{}
		// Saran Scope of Work: PIC dicocokkan ke anggota proyek; kalau tidak cocok, disimpan sebagai nama tamu.
		for _, t := range out.ScopeOfWork {
			var attention *string
			for wi, w := range out.Warnings {
				if !usedWarn[wi] && w.Task != "" && sameTask(t.Assignee, t.Task, w.Assignee, w.Task) {
					usedWarn[wi] = true
					a := "missing_from_mom"
					attention = &a
					break
				}
			}
			var assignee *int64
			name := t.Assignee
			if i := ai.MatchMember(t.Assignee, memberNames); i >= 0 {
				assignee, name = &memberIDs[i], memberNames[i]
			}
			var due *string
			if t.DueDate != "" {
				d := t.DueDate
				due = &d
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO mom_items (mom_id, mom_version_id, project_id, type, title, assignee_id, assignee_name, due_date, source, quote, attention)
				SELECT $1, $2, $3, 'action', $4, $5, NULLIF($6, ''), $7::date, 'ai', NULLIF($8, ''), $9
				WHERE NOT EXISTS (SELECT 1 FROM mom_items WHERE mom_id = $1 AND type = 'action' AND lower(title) = lower($4))`,
				momID, versionID, ref.projectID, t.Task, assignee, name, due, t.Quote, attention); err != nil {
				return err
			}
		}
		// "Dibahas di transkrip, tidak ada di MoM" jadi saran catatan yang bisa disetujui/diedit/ditolak.
		// Kalau yang terlewat adalah tugas, jadi saran task (Setujui = masuk Scope of Work).
		for wi, w := range out.Warnings {
			if w.Type != "missing_from_mom" || usedWarn[wi] {
				continue
			}
			if w.Task != "" {
				var assignee *int64
				name := w.Assignee
				if i := ai.MatchMember(w.Assignee, memberNames); i >= 0 {
					assignee, name = &memberIDs[i], memberNames[i]
				}
				var due *string
				if w.DueDate != "" {
					d := w.DueDate
					due = &d
				}
				if _, err := tx.Exec(ctx, `
					INSERT INTO mom_items (mom_id, mom_version_id, project_id, type, title, assignee_id, assignee_name, due_date, source, quote, attention)
					SELECT $1, $2, $3, 'action', $4, $5, NULLIF($6, ''), $7::date, 'ai', NULLIF($8, ''), 'missing_from_mom'
					WHERE NOT EXISTS (SELECT 1 FROM mom_items WHERE mom_id = $1 AND type = 'action' AND lower(title) = lower($4))`,
					momID, versionID, ref.projectID, w.Task, assignee, name, due, w.Ref); err != nil {
					return err
				}
				continue
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO mom_items (mom_id, mom_version_id, project_id, type, title, source, quote)
				SELECT $1, $2, $3, 'note', $4, 'ai', NULLIF($5, '')
				WHERE NOT EXISTS (SELECT 1 FROM mom_items WHERE mom_id = $1 AND type = 'note' AND lower(title) = lower($4))`,
				momID, versionID, ref.projectID, w.Message, w.Ref); err != nil {
				return err
			}
		}
		for _, r := range out.References {
			if _, err := tx.Exec(ctx, `
				INSERT INTO mom_items (mom_id, mom_version_id, project_id, type, title, url, source)
				SELECT $1, $2, $3, 'reference', $4, $5, 'ai'
				WHERE NOT EXISTS (SELECT 1 FROM mom_items WHERE mom_id = $1 AND type = 'reference' AND url = $5)`,
				momID, versionID, ref.projectID, r.Label, r.URL); err != nil {
				return err
			}
		}
		_, err := tx.Exec(ctx, `
			UPDATE moms SET status = CASE WHEN status = 'draft' THEN 'review' ELSE status END, updated_at = now()
			WHERE id = $1`, momID)
		return err
	})
	if err != nil {
		return err
	}

	a, err := h.queryAnalysis(ctx, momID)
	if err != nil {
		return err
	}
	return c.JSON(a)
}

// buildAIInput menyusun input AI dari versi MoM saat ini + 30 keputusan terverifikasi terakhir.
func (h *Handler) buildAIInput(ctx context.Context, momID, projectID int64) (ai.Input, int64, error) {
	var in ai.Input
	var versionID int64
	var sowJSON []byte
	err := h.db.QueryRow(ctx, `
		SELECT v.id, p.name, m.title, to_char(m.meeting_date, 'YYYY-MM-DD'),
		       COALESCE((SELECT array_agg(COALESCE(u.name, e->>'name') ORDER BY u.name NULLS LAST)
		                 FROM jsonb_array_elements(v.participants) e
		                 LEFT JOIN users u ON u.id = (e->>'userId')::bigint
		                 WHERE u.id IS NOT NULL OR e ? 'name'), '{}'::text[]),
		       COALESCE((SELECT jsonb_agg(jsonb_build_object(
		                    'Assignee', COALESCE(u.name, e->>'assigneeName', '?'),
		                    'Task', e->>'task',
		                    'DueDate', COALESCE(e->>'dueDate', '')))
		                 FROM jsonb_array_elements(v.scope_of_work) e
		                 LEFT JOIN users u ON u.id = (e->>'assigneeId')::bigint), '[]'::jsonb),
		       v.note, v.transcript
		FROM moms m
		JOIN projects p ON p.id = m.project_id
		JOIN mom_versions v ON v.mom_id = m.id AND v.version = m.current_version
		WHERE m.id = $1`, momID,
	).Scan(&versionID, &in.ProjectName, &in.MomTitle, &in.MeetingDate, &in.Participants, &sowJSON, &in.Note, &in.Transcript)
	if err != nil {
		return in, 0, err
	}
	if err := json.Unmarshal(sowJSON, &in.ScopeOfWork); err != nil {
		return in, 0, err
	}

	rows, err := h.db.Query(ctx, `
		SELECT i.id, i.title, COALESCE(i.reason, ''), to_char(i.verified_at, 'YYYY-MM-DD'), mo.title
		FROM mom_items i JOIN moms mo ON mo.id = i.mom_id
		WHERE i.project_id = $1 AND i.type = 'decision' AND i.status = 'verified' AND i.mom_id <> $2
		  AND NOT EXISTS (SELECT 1 FROM mom_items n WHERE n.supersedes_id = i.id AND n.status = 'verified')
		ORDER BY i.verified_at DESC NULLS LAST
		LIMIT $3`, projectID, momID, pastDecisionLimit)
	if err != nil {
		return in, 0, err
	}
	defer rows.Close()
	for rows.Next() {
		var p ai.PastDecision
		if err := rows.Scan(&p.ID, &p.Title, &p.Reason, &p.Date, &p.MomTitle); err != nil {
			return in, 0, err
		}
		in.Past = append(in.Past, p)
	}
	return in, versionID, rows.Err()
}

// computeWarnings: peringatan yang bisa dihitung dari data terstruktur dibuat di sini
// (lebih andal daripada meminta LLM), lalu digabung dengan missing_from_mom dari LLM.
func computeWarnings(in ai.Input, out ai.Output) []ai.Warning {
	past := map[int64]ai.PastDecision{}
	for _, p := range in.Past {
		past[p.ID] = p
	}
	w := []ai.Warning{}
	for _, d := range out.Decisions {
		if d.ConflictsWithID != nil {
			p := past[*d.ConflictsWithID]
			w = append(w, ai.Warning{
				Type:    "conflict",
				Message: fmt.Sprintf("“%s”: pada %s sudah diputuskan “%s” (%s).", d.Title, p.Date, p.Title, p.MomTitle),
				Ref:     d.Title,
			})
		}
	}
	for _, t := range in.ScopeOfWork {
		if t.DueDate == "" {
			w = append(w, ai.Warning{Type: "no_due_date", Message: fmt.Sprintf("%s, “%s”", t.Assignee, t.Task), Ref: t.Task})
		}
	}
	for _, d := range out.Decisions {
		if d.Reason == "" {
			w = append(w, ai.Warning{
				Type:    "no_reason",
				Message: fmt.Sprintf("“%s”. Tambahkan alasannya supaya mudah dipahami tim yang bergabung belakangan.", d.Title),
				Ref:     d.Title,
			})
		}
	}
	return append(w, out.Warnings...)
}

func (h *Handler) queryAnalysis(ctx context.Context, momID int64) (*MomAnalysis, error) {
	a := &MomAnalysis{Items: []MomItem{}, Warnings: []ai.Warning{}, PastDecisions: []PastDecisionOption{}}

	var run AIRunInfo
	var warnings []byte
	err := h.db.QueryRow(ctx, `
		SELECT r.model, r.prompt_version, r.error, COALESCE(r.latency_ms, 0), r.created_at, v.version, r.warnings
		FROM ai_runs r JOIN mom_versions v ON v.id = r.mom_version_id
		WHERE v.mom_id = $1 ORDER BY r.created_at DESC LIMIT 1`, momID,
	).Scan(&run.Model, &run.PromptVersion, &run.Error, &run.LatencyMs, &run.CreatedAt, &run.Version, &warnings)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if err == nil {
		a.LastRun = &run
		if run.Error == nil {
			if err := json.Unmarshal(warnings, &a.Warnings); err != nil {
				return nil, err
			}
		} else {
			// Run terakhir gagal: tampilkan peringatan dari run sukses sebelumnya.
			var prev []byte
			err := h.db.QueryRow(ctx, `
				SELECT r.warnings FROM ai_runs r JOIN mom_versions v ON v.id = r.mom_version_id
				WHERE v.mom_id = $1 AND r.error IS NULL ORDER BY r.created_at DESC LIMIT 1`, momID).Scan(&prev)
			if err == nil {
				if err := json.Unmarshal(prev, &a.Warnings); err != nil {
					return nil, err
				}
			} else if !errors.Is(err, pgx.ErrNoRows) {
				return nil, err
			}
		}
	}

	if err := h.fillExtracted(ctx, momID, &a.Extracted); err != nil {
		return nil, err
	}

	// Saran judul dari analisis terakhir yang berhasil
	if err := h.db.QueryRow(ctx, `
		SELECT COALESCE(r.output->>'title', '') FROM ai_runs r JOIN mom_versions v ON v.id = r.mom_version_id
		WHERE v.mom_id = $1 AND r.error IS NULL ORDER BY r.created_at DESC LIMIT 1`, momID).Scan(&a.SuggestedTitle); err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}

	rows, err := h.db.Query(ctx, `
		SELECT CASE WHEN i.type = 'action' THEN 'task' ELSE i.type END, i.uid::text, i.title,
		       COALESCE(i.reason, ''), COALESCE(i.url, ''), i.status, i.source,
		       old.uid::text, old.title, u.name, i.verified_at, COALESCE(i.quote, ''),
		       au.uid::text, COALESCE(au.name, i.assignee_name, ''), to_char(i.due_date, 'YYYY-MM-DD'), i.attention
		FROM mom_items i
		LEFT JOIN mom_items old ON old.id = i.supersedes_id
		LEFT JOIN users u ON u.id = i.verified_by
		LEFT JOIN users au ON au.id = i.assignee_id
		WHERE i.mom_id = $1 AND (i.type IN ('decision', 'reference', 'note') OR (i.type = 'action' AND i.source = 'ai'))
		ORDER BY CASE i.type WHEN 'action' THEN 0 WHEN 'decision' THEN 1 WHEN 'note' THEN 2 ELSE 3 END, i.id`, momID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var it MomItem
		if err := rows.Scan(&it.Type, &it.ID, &it.Title, &it.Reason, &it.URL, &it.Status, &it.Source,
			&it.SupersedesID, &it.Supersedes, &it.VerifiedBy, &it.VerifiedAt, &it.Quote,
			&it.AssigneeID, &it.AssigneeName, &it.DueDate, &it.Attention); err != nil {
			return nil, err
		}
		a.Items = append(a.Items, it)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rows.Close()

	rows, err = h.db.Query(ctx, `
		SELECT i.uid::text, i.title, mo.title
		FROM mom_items i JOIN moms mo ON mo.id = i.mom_id
		WHERE i.project_id = (SELECT project_id FROM moms WHERE id = $1) AND i.mom_id <> $1
		  AND i.type = 'decision' AND i.status = 'verified'
		  AND NOT EXISTS (SELECT 1 FROM mom_items n WHERE n.supersedes_id = i.id AND n.status = 'verified')
		ORDER BY i.verified_at DESC NULLS LAST
		LIMIT $2`, momID, pastDecisionLimit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var p PastDecisionOption
		if err := rows.Scan(&p.ID, &p.Title, &p.MomTitle); err != nil {
			return nil, err
		}
		a.PastDecisions = append(a.PastDecisions, p)
	}
	return a, rows.Err()
}

// fillExtracted membaca tanggal, link rekaman, dan peserta dari transkrip versi terbaru.
// Peserta dicocokkan ke anggota proyek; yang tidak cocok jadi peserta tamu.
func (h *Handler) fillExtracted(ctx context.Context, momID int64, e *Extracted) error {
	e.Participants = []draftParticipant{}
	var projectID int64
	var transcript string
	if err := h.db.QueryRow(ctx, `
		SELECT m.project_id, v.transcript FROM moms m
		JOIN mom_versions v ON v.mom_id = m.id AND v.version = m.current_version WHERE m.id = $1`, momID).
		Scan(&projectID, &transcript); err != nil {
		return err
	}
	if strings.TrimSpace(transcript) == "" {
		return nil
	}
	e.MeetingDate = ai.MeetingDate(transcript, time.Now())
	e.FathomURL = ai.RecordingURL(transcript)
	members, err := h.projectMembers(ctx, projectID)
	if err != nil {
		return err
	}
	names := make([]string, len(members))
	for i, m := range members {
		names[i] = m.name
	}
	seen := map[string]bool{}
	for _, s := range ai.Speakers(transcript) {
		p := draftParticipant{Name: s}
		if i := ai.MatchMember(s, names); i >= 0 {
			p.UserID, p.Name = &members[i].uid, members[i].name
		}
		if k := strings.ToLower(p.Name); !seen[k] {
			seen[k] = true
			e.Participants = append(e.Participants, p)
		}
	}
	return nil
}

// sameTask: PIC sama dan judul task mirip (sebagian besar kata sama), untuk mencocokkan
// task "terlewat" dari peringatan AI dengan saran Scope of Work.
func sameTask(a1, t1, a2, t2 string) bool {
	if a1 != "" && a2 != "" && !strings.EqualFold(strings.Fields(a1+" x")[0], strings.Fields(a2+" x")[0]) {
		return false
	}
	words := func(s string) map[string]bool {
		m := map[string]bool{}
		for _, w := range strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) }) {
			if len([]rune(w)) > 2 {
				m[w] = true
			}
		}
		return m
	}
	w1, w2 := words(t1), words(t2)
	if len(w1) == 0 || len(w2) == 0 {
		return false
	}
	common := 0
	for w := range w1 {
		if w2[w] {
			common++
		}
	}
	small := len(w1)
	if len(w2) < small {
		small = len(w2)
	}
	return float64(common) >= 0.6*float64(small)
}
