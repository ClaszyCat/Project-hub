package ai

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
)

// DraftPromptVersion: versi prompt pembuat template MoM (terpisah dari analisis keputusan).
const DraftPromptVersion = "draft-v1"

type DraftInput struct {
	ProjectName string
	Members     []string // nama anggota proyek, untuk PIC
	MeetingDate string   // YYYY-MM-DD, dasar tenggat relatif ("besok")
	Transcript  string
}

type DraftTask struct {
	Assignee string `json:"assignee"`
	Task     string `json:"task"`
	DueDate  string `json:"dueDate"` // YYYY-MM-DD atau ""
}

type Draft struct {
	Title       string      `json:"title"`
	ScopeOfWork []DraftTask `json:"scopeOfWork"`
	Notes       []string    `json:"notes"` // poin penting tambahan (opsional)
}

const draftSystemPrompt = `Kamu asisten PM di agensi digital Dipa Inhouse. Dari transkrip (atau ringkasan) Fathom sebuah meeting internal, buat DRAF template MoM yang akan dibagikan ke tim lewat chat. PM akan mengoreksi drafmu.

Tulis dalam Bahasa Indonesia yang ringkas. Transkrip sering campur Bahasa Indonesia/Inggris, salah eja nama, dan nama panggilan (mis. "Mas Raka" = "Rakha").

Isi:
1. title: judul MoM singkat yang menyebut topik utama, mis. "Feedback Klien Card Intelligence". Jangan pakai judul generik seperti "Impromptu Google Meet Meeting".
2. scopeOfWork: tugas konkret yang disepakati, satu baris per tugas per orang.
   - assignee: nama orang yang mengerjakan. Pakai ejaan dari daftar ANGGOTA PROYEK kalau orangnya ada di sana; kalau tidak ada, tulis nama seperti di transkrip.
   - task: kalimat kerja yang jelas dan bisa dicek, mis. "Menerapkan feedback klien di Card Intelligence: tampilan tanpa scroll dan data harga lebih detail".
   - dueDate: YYYY-MM-DD HANYA kalau tenggat disebut (hitung dari TANGGAL MEETING untuk kata seperti "besok", "Jumat"). Kalau tidak disebut, "".
   - Jangan masukkan hal yang bukan tugas (basa-basi, pertanyaan yang sudah terjawab).
3. notes: 0-5 poin penting lain yang perlu diketahui tim (keputusan, klarifikasi, catatan dari klien). Satu kalimat per poin. Boleh kosong.

Balas HANYA dengan satu objek JSON, tanpa markdown:
{"title": "", "scopeOfWork": [{"assignee": "", "task": "", "dueDate": ""}], "notes": [""]}`

func draftUserPrompt(in DraftInput) string {
	var b strings.Builder
	fmt.Fprintf(&b, "PROYEK: %s\nTANGGAL MEETING: %s\n", in.ProjectName, orDash(in.MeetingDate))
	fmt.Fprintf(&b, "ANGGOTA PROYEK: %s\n", orDash(strings.Join(in.Members, ", ")))
	if s := Speakers(in.Transcript); len(s) > 0 {
		fmt.Fprintf(&b, "PEMBICARA DI TRANSKRIP: %s\n", strings.Join(s, ", "))
	}
	t := in.Transcript
	if r := []rune(t); len(r) > 24000 {
		t = string(r[:24000]) + "\n[transkrip dipotong]"
	}
	fmt.Fprintf(&b, "\nTRANSKRIP FATHOM:\n%s\n", t)
	return b.String()
}

// DraftMoM membuat draf template MoM dari transkrip. Kalau JSON tidak valid, coba ulang sekali.
func (c *Client) DraftMoM(ctx context.Context, in DraftInput) (Draft, string, error) {
	model, err := c.Model(ctx)
	if err != nil {
		return Draft{}, model, err
	}
	if c.IsMock() {
		return mockDraft(in), model, nil
	}
	msgs := []message{
		{Role: "system", Content: draftSystemPrompt},
		{Role: "user", Content: draftUserPrompt(in)},
	}
	jsonMode := true
	var out Draft
	for attempt := 0; attempt < 2; attempt++ {
		raw, err := c.chat(ctx, model, msgs, jsonMode)
		if errors.Is(err, errResponseFormat) {
			jsonMode = false
			raw, err = c.chat(ctx, model, msgs, false)
		}
		if err != nil {
			return out, model, err
		}
		if err = decodeJSON(raw, &out); err == nil {
			return cleanDraft(out), model, nil
		}
		msgs = append(msgs,
			message{Role: "assistant", Content: raw},
			message{Role: "user", Content: "Jawaban tadi bukan JSON yang valid sesuai schema (" + err.Error() +
				"). Balas ulang HANYA dengan objek JSON sesuai schema, tanpa teks lain."})
	}
	return out, model, fmt.Errorf("output AI tidak valid setelah 2 percobaan: %w", err)
}

func cleanDraft(d Draft) Draft {
	out := Draft{Title: strings.TrimSpace(d.Title), ScopeOfWork: []DraftTask{}, Notes: []string{}}
	if r := []rune(out.Title); len(r) > 200 {
		out.Title = string(r[:200])
	}
	for _, t := range d.ScopeOfWork {
		t.Task = strings.TrimSpace(t.Task)
		t.Assignee = strings.TrimSpace(t.Assignee)
		t.DueDate = strings.TrimSpace(t.DueDate)
		if t.Task == "" {
			continue
		}
		if _, err := time.Parse("2006-01-02", t.DueDate); err != nil {
			t.DueDate = ""
		}
		out.ScopeOfWork = append(out.ScopeOfWork, t)
	}
	for _, n := range d.Notes {
		if n = strings.TrimSpace(n); n != "" {
			out.Notes = append(out.Notes, n)
		}
	}
	return out
}

var (
	nextStepsRe = regexp.MustCompile(`(?i)^(langkah selanjutnya|next steps|action items?|tindak lanjut)\s*:?\s*$`)
	taskLineRe  = regexp.MustCompile(`^\s*[-•*]\s*([^:]{2,40}):\s*(.+)$`)
	bulletRe    = regexp.MustCompile(`^\s*[-•*]\s*(.+)$`)
	pointsRe    = regexp.MustCompile(`(?i)^(poin utama|key takeaways|ringkasan)\s*:?\s*$`)
)

// mockDraft: tanpa LLM. Membaca format ringkasan Fathom ("Langkah Selanjutnya" berisi "- Nama: tugas").
func mockDraft(in DraftInput) Draft {
	d := Draft{Title: TranscriptTitle(in.Transcript), ScopeOfWork: []DraftTask{}, Notes: []string{}}
	section := ""
	for _, l := range strings.Split(in.Transcript, "\n") {
		t := strings.TrimSpace(l)
		switch {
		case nextStepsRe.MatchString(t):
			section = "tasks"
			continue
		case pointsRe.MatchString(t):
			section = "notes"
			continue
		case t != "" && !bulletRe.MatchString(t):
			section = ""
			continue
		}
		if section == "tasks" {
			if m := taskLineRe.FindStringSubmatch(l); m != nil {
				d.ScopeOfWork = append(d.ScopeOfWork, DraftTask{Assignee: strings.TrimSpace(m[1]), Task: strings.TrimSpace(m[2])})
			}
		}
		if section == "notes" && len(d.Notes) < 5 {
			if m := bulletRe.FindStringSubmatch(l); m != nil {
				d.Notes = append(d.Notes, strings.TrimSpace(m[1]))
			}
		}
	}
	return cleanDraft(d)
}
