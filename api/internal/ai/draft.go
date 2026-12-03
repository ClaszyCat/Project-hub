package ai

import (
	"regexp"
	"strings"
	"time"
	"unicode"
)

// Template MoM (judul, Scope of Work) dihasilkan oleh analisis (lihat prompt.go).
// File ini berisi tipe & pembersih template, serta pembaca ringkasan Fathom untuk mode uji.

type DraftInput struct {
	Transcript string
}

type DraftTask struct {
	Assignee string `json:"assignee"`
	Task     string `json:"task"`
	DueDate  string `json:"dueDate"` // YYYY-MM-DD atau ""
	Quote    string `json:"quote"`   // kutipan singkat transkrip yang jadi dasar
}

type Draft struct {
	Title       string      `json:"title"`
	ScopeOfWork []DraftTask `json:"scopeOfWork"`
	Notes       []string    `json:"notes"` // poin penting (mode uji)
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
		t.Quote = clipQuote(t.Quote)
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
	// Judul bagian tugas di ringkasan Fathom (ID/EN), mis. "Langkah Selanjutnya", "Item Tindakan", "Action Items".
	nextStepsRe = regexp.MustCompile(`(?i)^(langkah[- ](selanjutnya|berikutnya|lanjutan)|tindak lanjut|item tindakan|daftar tugas|pembagian tugas|tugas|to-?dos?|action items?|next steps?|follow[- ]ups?|scope of work)$`)
	pointsRe    = regexp.MustCompile(`(?i)^(poin utama|poin penting|key takeaways|ringkasan|highlights?|keputusan)$`)
	bulletRe    = regexp.MustCompile(`^(\s*)(?:[-•*▪◦‣]|\d{1,2}[.)])\s+(?:\[[ xX]?\]\s*)?(.+)$`)
	// "Nama: tugas" atau "Nama – tugas"; nama maks 4 kata dan tanpa titik
	nameTaskRe = regexp.MustCompile(`^([\p{L}][\p{L}'’ ]{0,38}?)\s*(?::|\s[-–—]\s)\s*(.+)$`)
	nameOnlyRe = regexp.MustCompile(`^([\p{L}][\p{L}'’ ]{0,38}?)\s*:$`)
	decorRe    = regexp.MustCompile("^[#>\\s]+|[*_`]+")              // untuk judul bagian
	emphRe     = regexp.MustCompile("[*_`]{1,3}([^*_`]+)[*_`]{1,3}") // **teks** -> teks, indentasi tetap
)

// plainLine membuang markdown (#, **, _), emoji di awal, dan titik dua di akhir judul.
func plainLine(s string) string {
	s = decorRe.ReplaceAllString(strings.TrimSpace(s), "")
	s = strings.TrimLeftFunc(s, func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != '-' && r != '•' && r != '*'
	})
	return strings.TrimSpace(s)
}

func isHeading(s string, re *regexp.Regexp) bool {
	return re.MatchString(strings.TrimSpace(strings.TrimSuffix(plainLine(s), ":")))
}

// mockDraft: tanpa LLM. Membaca ringkasan Fathom: bagian tugas ("Langkah Selanjutnya" dll.) berisi
// "- Nama: tugas", atau "- Nama:" diikuti sub-butir tugas. Transkrip mentah tidak bisa dibaca tanpa LLM.
func mockDraft(in DraftInput) Draft {
	d := Draft{Title: TranscriptTitle(in.Transcript), ScopeOfWork: []DraftTask{}, Notes: []string{}}
	section := ""
	owner, ownerIndent := "", -1
	notesIndent := -1
	for _, raw := range strings.Split(in.Transcript, "\n") {
		line := strings.TrimRight(emphRe.ReplaceAllString(raw, "$1"), " \t")
		t := strings.TrimSpace(line)
		if t == "" {
			continue
		}
		b := bulletRe.FindStringSubmatch(line)
		if b == nil {
			switch {
			case isHeading(t, nextStepsRe):
				section = "tasks"
			case isHeading(t, pointsRe):
				section, notesIndent = "notes", -1
			default:
				section = ""
			}
			owner, ownerIndent = "", -1
			continue
		}
		indent, text := len(b[1]), strings.TrimSpace(b[2])
		switch section {
		case "tasks":
			if owner != "" && indent > ownerIndent {
				d.ScopeOfWork = append(d.ScopeOfWork, DraftTask{Assignee: owner, Task: text})
				continue
			}
			owner, ownerIndent = "", -1
			if m := nameOnlyRe.FindStringSubmatch(text); m != nil && len(strings.Fields(m[1])) <= 4 {
				owner, ownerIndent = strings.TrimSpace(m[1]), indent
				continue
			}
			if m := nameTaskRe.FindStringSubmatch(text); m != nil && len(strings.Fields(m[1])) <= 4 {
				d.ScopeOfWork = append(d.ScopeOfWork, DraftTask{Assignee: strings.TrimSpace(m[1]), Task: strings.TrimSpace(m[2])})
			}
		case "notes":
			// Hanya butir level teratas (indent butir pertama di bagian ini); sub-butir dilewati.
			if notesIndent < 0 {
				notesIndent = indent
			}
			if indent <= notesIndent && len(d.Notes) < 5 {
				d.Notes = append(d.Notes, text)
			}
		}
	}
	return cleanDraft(d)
}
