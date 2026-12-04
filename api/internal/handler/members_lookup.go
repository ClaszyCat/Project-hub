package handler

import (
	"context"
)

// draftParticipant: peserta yang dibaca dari transkrip.
type draftParticipant struct {
	UserID *string `json:"userId"` // nil = bukan anggota proyek (tamu, nama dari transkrip)
	Name   string  `json:"name"`
}

type memberRef struct {
	id   int64
	uid  string
	name string
}

func (h *Handler) projectMembers(ctx context.Context, projectID int64) ([]memberRef, error) {
	rows, err := h.db.Query(ctx, `
		SELECT u.id, u.uid::text, u.name FROM project_members m JOIN users u ON u.id = m.user_id
		WHERE m.project_id = $1 ORDER BY u.name`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []memberRef{}
	for rows.Next() {
		var m memberRef
		if err := rows.Scan(&m.id, &m.uid, &m.name); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}
