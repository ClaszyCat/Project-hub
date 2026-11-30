package handler

import (
	"context"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"

	"github.com/dipa/project-hub/api/internal/ai"
)

type draftParticipant struct {
	UserID *string `json:"userId"` // nil = bukan anggota proyek (tamu, nama dari transkrip)
	Name   string  `json:"name"`
}

type draftSow struct {
	AssigneeID   *string `json:"assigneeId"`   // nil kalau nama tidak cocok dengan anggota
	AssigneeName string  `json:"assigneeName"` // nama dari AI, untuk petunjuk di form
	Task         string  `json:"task"`
	DueDate      *string `json:"dueDate"`
}

type MomDraft struct {
	Title        string             `json:"title"`
	MeetingDate  string             `json:"meetingDate"` // "" kalau tidak terbaca
	FathomURL    string             `json:"fathomUrl"`
	Participants []draftParticipant `json:"participants"`
	ScopeOfWork  []draftSow         `json:"scopeOfWork"`
	Notes        []string           `json:"notes"`
	Model        string             `json:"model"`
}

// POST /projects/:id/mom-draft  body {"transcript": "..."}
// Membuat draf template MoM dari transkrip/ringkasan Fathom. Tidak menyimpan apa pun:
// hasilnya mengisi form, lalu PM mengoreksi dan menyimpan sendiri.
func (h *Handler) DraftMom(c *fiber.Ctx) error {
	projectID, err := h.projectIDParam(c)
	if err != nil {
		return err
	}
	access, err := h.loadAccess(c, projectID)
	if err != nil {
		return err
	}
	if !access.CanManage() {
		return fiber.NewError(fiber.StatusForbidden, "Hanya PM proyek atau Admin yang bisa membuat MoM")
	}
	var body struct {
		Transcript string `json:"transcript"`
	}
	if err := c.BodyParser(&body); err != nil {
		return fiber.NewError(fiber.StatusBadRequest, "Format request tidak valid")
	}
	transcript := strings.TrimSpace(body.Transcript)
	if len([]rune(transcript)) < 40 {
		return fiber.NewError(fiber.StatusBadRequest, "Tempel transkrip atau ringkasan Fathom dulu")
	}
	if len(transcript) > 400_000 {
		return fiber.NewError(fiber.StatusRequestEntityTooLarge, "Transkrip terlalu panjang")
	}

	ctx := c.UserContext()
	client, err := h.aiClient(ctx)
	if err != nil {
		return err
	}
	if client == nil {
		return fiber.NewError(fiber.StatusServiceUnavailable, "AI belum dikonfigurasi. Admin bisa mengaturnya di menu Pengaturan.")
	}

	var projectName string
	if err := h.db.QueryRow(ctx, `SELECT name FROM projects WHERE id = $1`, projectID).Scan(&projectName); err != nil {
		return err
	}
	members, err := h.projectMembers(ctx, projectID)
	if err != nil {
		return err
	}
	names := make([]string, len(members))
	for i, m := range members {
		names[i] = m.name
	}

	date := ai.MeetingDate(transcript, time.Now())
	aiCtx, cancel := context.WithTimeout(ctx, analyzeTimeout)
	defer cancel()
	d, model, err := client.DraftMoM(aiCtx, ai.DraftInput{
		ProjectName: projectName, Members: names, MeetingDate: date, Transcript: transcript,
	})
	if err != nil {
		log.Printf("draft MoM proyek %d gagal (model %q): %v", projectID, model, err)
		msg := err.Error()
		switch {
		case errors.Is(aiCtx.Err(), context.DeadlineExceeded):
			msg = "AI tidak merespons dalam 30 detik"
		case strings.Contains(msg, "HTTP 401"), strings.Contains(msg, "HTTP 403"):
			msg = "server AI menolak API key (kosong atau salah). Admin bisa memperbaikinya di Pengaturan"
		}
		return fiber.NewError(fiber.StatusBadGateway, "Gagal membuat template: "+msg+". Coba lagi, atau isi manual.")
	}

	out := MomDraft{
		Title: d.Title, MeetingDate: date, FathomURL: ai.RecordingURL(transcript),
		Participants: []draftParticipant{}, ScopeOfWork: []draftSow{}, Notes: d.Notes, Model: model,
	}
	if out.Title == "" {
		out.Title = ai.TranscriptTitle(transcript)
	}
	seen := map[string]bool{}
	for _, s := range ai.Speakers(transcript) {
		p := draftParticipant{Name: s}
		if i := ai.MatchMember(s, names); i >= 0 {
			p.UserID, p.Name = &members[i].uid, members[i].name
		}
		key := strings.ToLower(p.Name)
		if !seen[key] {
			seen[key] = true
			out.Participants = append(out.Participants, p)
		}
	}
	for _, t := range d.ScopeOfWork {
		row := draftSow{AssigneeName: t.Assignee, Task: t.Task}
		if t.DueDate != "" {
			due := t.DueDate
			row.DueDate = &due
		}
		if i := ai.MatchMember(t.Assignee, names); i >= 0 {
			row.AssigneeID, row.AssigneeName = &members[i].uid, members[i].name
		}
		out.ScopeOfWork = append(out.ScopeOfWork, row)
	}
	return c.JSON(out)
}

type memberRef struct {
	uid  string
	name string
}

func (h *Handler) projectMembers(ctx context.Context, projectID int64) ([]memberRef, error) {
	rows, err := h.db.Query(ctx, `
		SELECT u.uid::text, u.name FROM project_members m JOIN users u ON u.id = m.user_id
		WHERE m.project_id = $1 ORDER BY u.name`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []memberRef{}
	for rows.Next() {
		var m memberRef
		if err := rows.Scan(&m.uid, &m.name); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}
