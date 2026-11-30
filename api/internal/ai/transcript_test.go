package ai

import (
	"reflect"
	"testing"
	"time"
)

const sampleTranscript = `Impromptu Google Meet Meeting - November 30
VIEW RECORDING - 13 mins (No highlights): https://fathom.video/share/UQizWoADk_QsxzVhyBQmhj-4xnD69LD8

---

0:13 - 424_RAFIDHIYA BAGUS FARIZKI (webmail.umm.ac.id)
  Tunggu masyarakat, sebentar ya.

8:14 - Rakha Labib Ramadhan
  Mau confirm berarti untuk rules mengenai semua informasi dilihat tanpa scrolling?

8:30 - 424_RAFIDHIYA BAGUS FARIZKI (webmail.umm.ac.id)
  Jadi, kalau kita baca dari sini ya.

9:53 - LintangParikesit
  Mungkin mau nanya sih Mas Yovii.

13:14 - Puji ari
  Thank you.`

const sampleSummary = `Impromptu Google Meet Meeting - November 30
VIEW RECORDING: https://fathom.video/share/UQizWoADk_QsxzVhyBQmhj-4xnD69LD8
Tujuan Pertemuan

Meninjau feedback klien dan mengklarifikasi prioritas desain untuk Card Intelligence.

Poin Utama

  - Card Intelligence harus tanpa scroll: semua data penting harus terlihat dalam satu tampilan.
  - Axe Reveal dapat di-scroll: alat pencarian umum.

Langkah Selanjutnya

  - Rakha: Menerapkan feedback klien pada Card Intelligence, dengan fokus pada tata letak tanpa scroll.
  - Yovii: Mengonfirmasi lembur Rakha dengan Mbak Puput jika diperlukan.
  - Lintang: Melanjutkan desain Axe Reveal, dengan catatan bahwa scroll diizinkan.`

func TestSpeakers(t *testing.T) {
	got := Speakers(sampleTranscript)
	want := []string{"Rafidhiya Bagus Farizki", "Rakha Labib Ramadhan", "LintangParikesit", "Puji ari"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("Speakers = %q, want %q", got, want)
	}
}

func TestRecordingURLAndTitle(t *testing.T) {
	if u := RecordingURL(sampleTranscript); u != "https://fathom.video/share/UQizWoADk_QsxzVhyBQmhj-4xnD69LD8" {
		t.Errorf("RecordingURL = %q", u)
	}
	if ti := TranscriptTitle(sampleTranscript); ti != "Impromptu Google Meet Meeting" {
		t.Errorf("TranscriptTitle = %q", ti)
	}
}

func TestMeetingDate(t *testing.T) {
	now := time.Date(2026, 11, 30, 15, 0, 0, 0, time.UTC)
	cases := map[string]string{
		"Meeting - November 30":     "2026-11-30",
		"Sync - Dec 3":              "2026-12-03", // <= 7 hari ke depan: tahun ini
		"Sync - December 25":        "2025-12-25", // jauh ke depan: tahun lalu
		"Rapat - 12 Agustus 2025":   "2025-08-12",
		"Meeting - November 31":     "",
		"Tidak ada tanggal di sini": "",
	}
	for in, want := range cases {
		if got := MeetingDate(in, now); got != want {
			t.Errorf("MeetingDate(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestMatchMember(t *testing.T) {
	members := []string{"Azka", "Jihan", "Rakha", "Rina Pratama", "Yovi", "Lintang Parikesit"}
	cases := map[string]int{
		"Rakha Labib Ramadhan":    2,
		"Yovii":                   4,  // salah eja satu huruf
		"LintangParikesit":        -1, // satu kata gabungan, tidak dipecah
		"Lintang":                 5,
		"Puji ari":                -1,
		"Rafidhiya Bagus Farizki": -1,
	}
	for in, want := range cases {
		if got := MatchMember(in, members); got != want {
			t.Errorf("MatchMember(%q) = %d, want %d", in, got, want)
		}
	}
	// Ambigu: dua anggota bernama Rina -> tidak dipilih
	if got := MatchMember("Rina", []string{"Rina Pratama", "Rina Sari"}); got != -1 {
		t.Errorf("ambigu harus -1, dapat %d", got)
	}
}

func TestMockDraftFromFathomSummary(t *testing.T) {
	d := mockDraft(DraftInput{Transcript: sampleSummary})
	if d.Title != "Impromptu Google Meet Meeting" {
		t.Errorf("Title = %q", d.Title)
	}
	if len(d.ScopeOfWork) != 3 || d.ScopeOfWork[0].Assignee != "Rakha" || d.ScopeOfWork[1].Assignee != "Yovii" {
		t.Fatalf("ScopeOfWork = %+v", d.ScopeOfWork)
	}
	if len(d.Notes) != 2 {
		t.Errorf("Notes = %q", d.Notes)
	}
}

func TestCleanDraftDropsBadDates(t *testing.T) {
	d := cleanDraft(Draft{Title: " X ", ScopeOfWork: []DraftTask{
		{Assignee: "A", Task: "t1", DueDate: "besok"},
		{Assignee: "B", Task: "  ", DueDate: "2026-12-01"},
		{Assignee: "C", Task: "t3", DueDate: "2026-12-01"},
	}})
	if d.Title != "X" || len(d.ScopeOfWork) != 2 || d.ScopeOfWork[0].DueDate != "" || d.ScopeOfWork[1].DueDate != "2026-12-01" {
		t.Fatalf("cleanDraft = %+v", d)
	}
}

func TestMockDraftSummaryVariants(t *testing.T) {
	cases := map[string]string{
		"markdown + item tindakan": "Rapat - 25 November\n\n## Item Tindakan:\n- **Lintang**: Ekspor semua desain ke PDF\n- [ ] Rakha: Revisi homepage\n",
		"nama lalu sub-butir":      "Rapat\n\nLangkah Berikutnya\n\n- Lintang:\n    - Ekspor semua desain ke PDF\n- Rakha:\n    - Revisi homepage\n",
		"bernomor + tanda pisah":   "Rapat\n\nNext Steps\n1. Lintang – Ekspor semua desain ke PDF\n2. Rakha – Revisi homepage\n",
	}
	for name, in := range cases {
		d := mockDraft(DraftInput{Transcript: in})
		if len(d.ScopeOfWork) != 2 || d.ScopeOfWork[0].Assignee != "Lintang" || d.ScopeOfWork[0].Task != "Ekspor semua desain ke PDF" ||
			d.ScopeOfWork[1].Assignee != "Rakha" {
			t.Errorf("%s: ScopeOfWork = %+v", name, d.ScopeOfWork)
		}
	}
	// Poin utama dengan titik dua bukan tugas
	d := mockDraft(DraftInput{Transcript: "Rapat\n\nPoin Utama\n- Permintaan Klien: semua desain diekspor ke PDF\n"})
	if len(d.ScopeOfWork) != 0 || len(d.Notes) != 1 {
		t.Errorf("poin utama: %+v", d)
	}
}
