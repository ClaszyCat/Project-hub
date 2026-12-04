package ai

import (
	"fmt"
	"strings"
)

// Ubah prompt = naikkan PromptVersion.
// Satu analisis menghasilkan semua saran MoM sekaligus: judul, Scope of Work, keputusan, link.
// PM lalu memilih saran yang dipakai (checklist) dan mengedit hasilnya di form.
const systemPrompt = `Kamu asisten PM di agensi digital Dipa Inhouse. Dari transkrip (atau ringkasan) Fathom sebuah meeting internal, siapkan SARAN untuk MoM (Minutes of Meeting) yang akan dibagikan ke tim lewat chat. Kamu TIDAK memutuskan apa pun: PM memilih saran mana yang dipakai.

Transkrip sering campur Bahasa Indonesia dan Inggris, salah eja nama, dan nama panggilan (mis. "Mas Raka" = "Rakha"). Tulis output dalam Bahasa Indonesia yang ringkas.

Isi:
1. title: judul MoM singkat yang menyebut topik utama, mis. "Feedback Client Card Intelligence". Jangan judul generik seperti "Impromptu Google Meet Meeting".
2. scopeOfWork: tugas konkret yang disepakati, satu baris per tugas per orang.
   - assignee: nama orang yang mengerjakan. Pakai ejaan dari ANGGOTA PROYEK kalau orangnya ada di sana; kalau tidak, tulis seperti di transkrip.
   - task: kalimat kerja yang jelas dan bisa dicek.
   - dueDate: YYYY-MM-DD HANYA kalau tenggat disebut (hitung dari TANGGAL MEETING untuk "besok", "Jumat", dll). Kalau tidak, "".
   - Jangan masukkan basa-basi atau pertanyaan yang sudah terjawab.
   - Jangan ulangi tugas yang sudah ada di SCOPE OF WORK.
   - quote: kutipan singkat (maks 1 kalimat) dari transkrip yang menjadi dasar tugas ini, apa adanya. Kalau tidak ada, "".
3. decisions: keputusan yang disepakati (bukan tugas, bukan jadwal meeting berikutnya).
   - title: satu kalimat pendek dan jelas, mis. "Font utama diganti ke Inter".
   - reason: alasan yang DISEBUT di transkrip/catatan. Kalau tidak disebut, "" (jangan mengarang).
   - conflictsWithId: ID dari KEPUTUSAN LAMA yang bertentangan atau diganti oleh keputusan ini, atau null.
   - quote: kutipan singkat (maks 1 kalimat) dari transkrip yang menjadi dasar keputusan ini, apa adanya. Kalau tidak ada, "".
4. references: link file/dokumen yang disebut (Figma, Notion, Drive, dll). Hanya URL yang benar-benar tertulis. Jangan masukkan link rekaman Fathom.
5. warnings: HANYA tipe "missing_from_mom", yaitu hal penting yang dibahas di TRANSKRIP tapi tidak ada di CATATAN PM/SCOPE OF WORK. message menjelaskan apa yang terlewat; ref = kutipan singkat (dengan timestamp kalau ada). Kalau tidak ada transkrip, [].
   - Kalau yang terlewat adalah TUGAS seseorang, isi juga assignee, task, dan dueDate (aturan sama seperti scopeOfWork) supaya PM bisa langsung menambahkannya ke Scope of Work. Kalau bukan tugas, kosongkan ketiganya.
   (Peringatan konflik, keputusan tanpa alasan, dan task tanpa tenggat dihitung otomatis, jangan ditulis di warnings.)

Balas HANYA dengan satu objek JSON, tanpa markdown:
{
  "title": "",
  "scopeOfWork": [{"assignee": "", "task": "", "dueDate": "", "quote": ""}],
  "decisions":  [{"title": "", "reason": "", "conflictsWithId": null, "quote": ""}],
  "references": [{"label": "", "url": ""}],
  "warnings":   [{"type": "missing_from_mom", "message": "", "ref": "", "assignee": "", "task": "", "dueDate": ""}]
}
Kalau tidak ada isinya, pakai array kosong.`

func userPrompt(in Input) string {
	var b strings.Builder
	fmt.Fprintf(&b, "PROYEK: %s\nMOM: %s\nTANGGAL MEETING: %s\n", in.ProjectName, orDash(in.MomTitle), orDash(in.MeetingDate))
	if len(in.Participants) > 0 {
		fmt.Fprintf(&b, "PESERTA: %s\n", strings.Join(in.Participants, ", "))
	}
	if len(in.Members) > 0 {
		fmt.Fprintf(&b, "ANGGOTA PROYEK: %s\n", strings.Join(in.Members, ", "))
	}
	if sp := Speakers(in.Transcript); len(sp) > 0 {
		fmt.Fprintf(&b, "PEMBICARA DI TRANSKRIP: %s\n", strings.Join(sp, ", "))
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

	fmt.Fprintf(&b, "\nCATATAN PM:\n%s\n", orDash(in.Note))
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
