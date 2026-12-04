package ai

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
)

// PromptVersion disimpan di ai_runs supaya hasil antar versi prompt bisa dibandingkan.
const PromptVersion = "v4" // v4: task yang terlewat di warnings punya assignee/task/dueDate // v2: satu analisis = template (judul, Scope of Work) + keputusan + link

type PastDecision struct {
	ID       int64
	Title    string
	Reason   string
	Date     string // YYYY-MM-DD
	MomTitle string
}

type SowTask struct {
	Assignee string
	Task     string
	DueDate  string // kosong kalau belum ada
}

type Input struct {
	ProjectName  string
	MomTitle     string
	MeetingDate  string
	Participants []string
	Members      []string // anggota proyek, untuk ejaan PIC Scope of Work
	ScopeOfWork  []SowTask
	Note         string
	Transcript   string
	Past         []PastDecision // keputusan terverifikasi terakhir, untuk deteksi konflik
}

type Decision struct {
	Title           string `json:"title"`
	Reason          string `json:"reason"`
	ConflictsWithID *int64 `json:"conflictsWithId"`
	Quote           string `json:"quote"` // kutipan singkat transkrip yang jadi dasar
}

type Reference struct {
	Label string `json:"label"`
	URL   string `json:"url"`
}

type Warning struct {
	Type    string `json:"type"` // conflict | no_reason | no_due_date | missing_from_mom
	Message string `json:"message"`
	Ref     string `json:"ref"`
	// Diisi kalau yang terlewat adalah tugas seseorang: jadi saran Scope of Work.
	Assignee string `json:"assignee,omitempty"`
	Task     string `json:"task,omitempty"`
	DueDate  string `json:"dueDate,omitempty"`
}

type Output struct {
	Title       string      `json:"title"`
	ScopeOfWork []DraftTask `json:"scopeOfWork"`
	Decisions   []Decision  `json:"decisions"`
	References  []Reference `json:"references"`
	Warnings    []Warning   `json:"warnings"`
}

// Analyze memanggil LLM. Kalau JSON tidak valid, coba ulang sekali dengan pesan koreksi.
// raw = teks jawaban terakhir (disimpan di ai_runs untuk debug).
func (c *Client) Analyze(ctx context.Context, in Input) (out Output, model string, raw string, err error) {
	model, err = c.Model(ctx)
	if err != nil {
		return out, model, "", err
	}
	if c.IsMock() {
		return mockAnalyze(in), model, "", nil
	}

	msgs := []message{
		{Role: "system", Content: systemPrompt},
		{Role: "user", Content: userPrompt(in)},
	}
	jsonMode := true
	for attempt := 0; attempt < 2; attempt++ {
		raw, err = c.chat(ctx, model, msgs, jsonMode)
		if errors.Is(err, errResponseFormat) {
			jsonMode = false
			raw, err = c.chat(ctx, model, msgs, false)
		}
		if err != nil {
			return out, model, raw, err
		}
		out, err = parse(raw, in.Past)
		if err == nil {
			return out, model, raw, nil
		}
		msgs = append(msgs,
			message{Role: "assistant", Content: raw},
			message{Role: "user", Content: "Jawaban tadi bukan JSON yang valid sesuai schema (" + err.Error() +
				"). Balas ulang HANYA dengan objek JSON sesuai schema, tanpa teks lain."})
	}
	return out, model, raw, fmt.Errorf("output AI tidak valid setelah 2 percobaan: %w", err)
}

var fence = regexp.MustCompile("(?s)^```(?:json)?\\s*(.*?)\\s*```$")

// decodeJSON mengambil objek JSON dari jawaban LLM (boleh dibungkus ```json atau diberi kalimat).
func decodeJSON(raw string, v any) error {
	s := strings.TrimSpace(raw)
	if m := fence.FindStringSubmatch(s); m != nil {
		s = m[1]
	}
	// Beberapa model menambah kalimat sebelum/sesudah JSON.
	if i, j := strings.Index(s, "{"), strings.LastIndex(s, "}"); i >= 0 && j > i {
		s = s[i : j+1]
	}
	return json.NewDecoder(strings.NewReader(s)).Decode(v)
}

// parse memvalidasi output LLM dan membuang isi yang tidak masuk akal.
func parse(raw string, past []PastDecision) (Output, error) {
	var out Output
	if err := decodeJSON(raw, &out); err != nil {
		return out, err
	}

	pastIDs := map[int64]bool{}
	for _, p := range past {
		pastIDs[p.ID] = true
	}
	clean := Output{Decisions: []Decision{}, References: []Reference{}, Warnings: []Warning{}}
	// Template: judul & Scope of Work dibersihkan dengan aturan yang sama seperti draf
	t := cleanDraft(Draft{Title: out.Title, ScopeOfWork: out.ScopeOfWork})
	clean.Title, clean.ScopeOfWork = t.Title, t.ScopeOfWork
	for _, d := range out.Decisions {
		d.Title = strings.TrimSpace(d.Title)
		d.Reason = strings.TrimSpace(d.Reason)
		if d.Title == "" {
			continue
		}
		d.Quote = clipQuote(d.Quote)
		if d.ConflictsWithID != nil && !pastIDs[*d.ConflictsWithID] {
			d.ConflictsWithID = nil // jangan percaya ID yang tidak kita kirim
		}
		clean.Decisions = append(clean.Decisions, d)
	}
	for _, r := range out.References {
		r.URL = strings.TrimSpace(r.URL)
		r.Label = strings.TrimSpace(r.Label)
		if !strings.HasPrefix(r.URL, "http://") && !strings.HasPrefix(r.URL, "https://") {
			continue
		}
		// Rekaman Fathom sudah punya kolom sendiri, bukan file tambahan.
		if strings.Contains(strings.ToLower(r.URL), "fathom.video") {
			continue
		}
		if r.Label == "" {
			r.Label = r.URL
		}
		clean.References = append(clean.References, r)
	}
	for _, w := range out.Warnings {
		w.Message = strings.TrimSpace(w.Message)
		// Hanya missing_from_mom yang diambil dari LLM; conflict, no_reason, dan
		// no_due_date dihitung di Go dari data terstruktur (lebih andal).
		if w.Type != "missing_from_mom" || w.Message == "" {
			continue
		}
		w.Assignee, w.Task, w.DueDate = strings.TrimSpace(w.Assignee), strings.TrimSpace(w.Task), strings.TrimSpace(w.DueDate)
		if _, err := time.Parse("2006-01-02", w.DueDate); err != nil {
			w.DueDate = ""
		}
		if w.Task == "" {
			w.Assignee, w.DueDate = "", ""
		}
		clean.Warnings = append(clean.Warnings, w)
	}
	return clean, nil
}

var (
	urlRe      = regexp.MustCompile(`https?://[^\s)"'<>]+`)
	sentenceRe = regexp.MustCompile(`\.\s+|\n+`) // titik di "1.5px" bukan akhir kalimat
)

// mockAnalyze: hasil buatan tanpa LLM, supaya alur review bisa dites tanpa API key.
func mockAnalyze(in Input) Output {
	out := Output{Decisions: []Decision{}, References: []Reference{}, Warnings: []Warning{}}
	// Template dari ringkasan Fathom (bagian "Langkah Selanjutnya"), sama dengan draf mode uji.
	d := mockDraft(DraftInput{Transcript: in.Transcript})
	out.Title, out.ScopeOfWork = d.Title, d.ScopeOfWork
	// Tanpa Note: poin utama ringkasan jadi kandidat keputusan
	if strings.TrimSpace(in.Note) == "" {
		for _, n := range d.Notes {
			out.Decisions = append(out.Decisions, Decision{Title: n})
		}
	}
	for _, s := range sentenceRe.Split(in.Note, -1) {
		s = strings.TrimRight(strings.TrimSpace(urlRe.ReplaceAllString(s, "")), ".")
		if len(s) < 12 {
			continue
		}
		d := Decision{Title: s}
		if i := strings.Index(strings.ToLower(s), " biar "); i > 0 {
			d.Title, d.Reason = strings.TrimSpace(s[:i]), strings.TrimSpace(s[i+1:])
		}
		out.Decisions = append(out.Decisions, d)
	}
	for _, u := range urlRe.FindAllString(in.Note+" "+in.Transcript, -1) {
		if !strings.Contains(strings.ToLower(u), "fathom.video") {
			out.References = append(out.References, Reference{Label: u, URL: u})
		}
	}
	return out
}

// clipQuote: kutipan transkrip dirapikan (spasi) dan dibatasi 200 karakter.
func clipQuote(q string) string {
	q = strings.Join(strings.Fields(q), " ")
	q = strings.Trim(q, `"“”'`)
	if r := []rune(q); len(r) > 200 {
		q = string(r[:200]) + "…"
	}
	return q
}
