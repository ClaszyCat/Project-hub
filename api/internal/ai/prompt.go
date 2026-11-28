package ai

import (
	"fmt"
	"strings"
)

// Ubah prompt = naikkan PromptVersion.
const systemPrompt = `Kamu asisten PM di agensi digital Dipa Inhouse. Tugasmu membaca MoM (Minutes of Meeting) alignment internal tim, lalu mengekstrak informasi untuk direview PM. Kamu TIDAK memutuskan apa pun; PM yang memverifikasi.

MoM sering campur Bahasa Indonesia dan Inggris, dan memakai nama panggilan. Tulis output dalam Bahasa Indonesia yang ringkas.

Ekstrak:
1. decisions: keputusan yang disepakati di Note atau transkrip. Bukan task/to-do, bukan jadwal meeting berikutnya.
   - title: satu kalimat pendek dan jelas, mis. "Font utama diganti ke Inter".
   - reason: alasan yang DISEBUT di MoM/transkrip. Kalau tidak disebut, isi "" (jangan mengarang).
   - conflictsWithId: ID keputusan lama (dari daftar KEPUTUSAN LAMA) yang bertentangan atau diganti oleh keputusan ini, atau null.
2. references: link file/dokumen yang disebut (Figma, Notion, Drive, dll). Hanya URL yang benar-benar tertulis.
3. warnings: HANYA tipe "missing_from_mom", yaitu hal penting (keputusan, perubahan scope, task) yang dibahas di TRANSKRIP tapi tidak tertulis di Note/Scope of Work. message menjelaskan apa yang terlewat; ref = kutipan singkat transkrip (dengan timestamp kalau ada). Kalau tidak ada transkrip, warnings = [].
   (Peringatan konflik, keputusan tanpa alasan, dan task tanpa tenggat dihitung otomatis dari field di atas, jangan ditulis di warnings.)

Balas HANYA dengan satu objek JSON, tanpa markdown, dengan schema:
{
  "decisions":  [{"title": "", "reason": "", "conflictsWithId": null}],
  "references": [{"label": "", "url": ""}],
  "warnings":   [{"type": "missing_from_mom", "message": "", "ref": ""}]
}
Kalau tidak ada isinya, pakai array kosong.`

func userPrompt(in Input) string {
	var b strings.Builder
	fmt.Fprintf(&b, "PROYEK: %s\nMOM: %s (%s)\n", in.ProjectName, in.MomTitle, in.MeetingDate)
	if len(in.Participants) > 0 {
		fmt.Fprintf(&b, "PESERTA: %s\n", strings.Join(in.Participants, ", "))
	}

	b.WriteString("\nKEPUTUSAN LAMA (sudah diverifikasi, terbaru dulu):\n")
	if len(in.Past) == 0 {
		b.WriteString("(belum ada)\n")
	}
	for _, p := range in.Past {
		fmt.Fprintf(&b, "- [id=%d] %s (%s, %s)", p.ID, p.Title, p.Date, p.MomTitle)
		if p.Reason != "" {
			fmt.Fprintf(&b, " — alasan: %s", p.Reason)
		}
		b.WriteString("\n")
	}

	b.WriteString("\nSCOPE OF WORK:\n")
	if len(in.ScopeOfWork) == 0 {
		b.WriteString("(kosong)\n")
	}
	for _, t := range in.ScopeOfWork {
		due := t.DueDate
		if due == "" {
			due = "tanpa tenggat"
		}
		fmt.Fprintf(&b, "- %s: %s (%s)\n", t.Assignee, t.Task, due)
	}

	fmt.Fprintf(&b, "\nNOTE:\n%s\n", orDash(in.Note))
	if strings.TrimSpace(in.Transcript) != "" {
		// Batasi panjang supaya tidak melebihi context window model kecil.
		t := in.Transcript
		if r := []rune(t); len(r) > 24000 {
			t = string(r[:24000]) + "\n[transkrip dipotong]"
		}
		fmt.Fprintf(&b, "\nTRANSKRIP FATHOM:\n%s\n", t)
	} else {
		b.WriteString("\nTRANSKRIP FATHOM: (tidak ada)\n")
	}
	return b.String()
}

func orDash(s string) string {
	if strings.TrimSpace(s) == "" {
		return "-"
	}
	return s
}
