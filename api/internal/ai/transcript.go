package ai

import (
	"regexp"
	"strconv"
	"strings"
	"time"
)

var (
	speakerRe   = regexp.MustCompile(`(?m)^\s*\d{1,2}:\d{2}(?::\d{2})?\s+-\s+(.+?)\s*$`)
	recordingRe = regexp.MustCompile(`https://fathom\.video/[^\s)"'<>]+`)
	dateRe      = regexp.MustCompile(`(?i)\b(january|february|march|april|may|june|july|august|september|october|november|december|januari|februari|maret|mei|juni|juli|agustus|oktober|desember|jan|feb|mar|apr|jun|jul|aug|agu|agt|sep|oct|okt|nov|dec|des)\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?\b|\b(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)(?:\s+(\d{4}))?\b`)
)

var months = map[string]time.Month{
	"jan": 1, "january": 1, "januari": 1, "feb": 2, "february": 2, "februari": 2, "mar": 3, "march": 3, "maret": 3,
	"apr": 4, "april": 4, "may": 5, "mei": 5, "jun": 6, "june": 6, "juni": 6, "jul": 7, "july": 7, "juli": 7,
	"aug": 8, "agu": 8, "agt": 8, "august": 8, "agustus": 8, "sep": 9, "september": 9, "oct": 10, "okt": 10,
	"october": 10, "oktober": 10, "nov": 11, "november": 11, "dec": 12, "des": 12, "december": 12, "desember": 12,
}

// Speakers: nama pembicara unik dari baris "0:13 - Nama" transkrip Fathom, urut kemunculan.
func Speakers(transcript string) []string {
	out := []string{}
	seen := map[string]bool{}
	for _, m := range speakerRe.FindAllStringSubmatch(transcript, -1) {
		n := CleanSpeaker(m[1])
		k := strings.ToLower(n)
		if n == "" || seen[k] {
			continue
		}
		seen[k] = true
		out = append(out, n)
	}
	return out
}

// RecordingURL: link fathom.video pertama di transkrip ("VIEW RECORDING ...: https://fathom.video/share/...").
func RecordingURL(transcript string) string {
	return recordingRe.FindString(transcript)
}

// MeetingDate membaca tanggal dari judul transkrip ("Impromptu Google Meet Meeting - November 30").
// Tanpa tahun: dipakai tahun now, atau tahun lalu kalau hasilnya lebih dari seminggu ke depan.
// Kosong kalau tidak ditemukan di 5 baris pertama.
func MeetingDate(transcript string, now time.Time) string {
	lines := strings.SplitN(transcript, "\n", 6)
	if len(lines) > 5 {
		lines = lines[:5]
	}
	m := dateRe.FindStringSubmatch(strings.Join(lines, "\n"))
	if m == nil {
		return ""
	}
	monName, dayS, yearS := m[1], m[2], m[3]
	if monName == "" {
		monName, dayS, yearS = m[5], m[4], m[6]
	}
	mon := months[strings.ToLower(monName)]
	day, _ := strconv.Atoi(dayS)
	if mon == 0 || day < 1 || day > 31 {
		return ""
	}
	year := now.Year()
	explicit := yearS != ""
	if explicit {
		year, _ = strconv.Atoi(yearS)
	}
	d := time.Date(year, mon, day, 0, 0, 0, 0, now.Location())
	if d.Day() != day {
		return "" // mis. 31 November
	}
	if !explicit && d.After(now.AddDate(0, 0, 7)) {
		d = d.AddDate(-1, 0, 0)
	}
	return d.Format("2006-01-02")
}

var dateSuffixRe = regexp.MustCompile(`\s*[-–—|·]\s*[^-–—|·]*\d[^-–—|·]*$`)

// TranscriptTitle: baris pertama transkrip tanpa tanggal, mis. "Impromptu Google Meet Meeting".
func TranscriptTitle(transcript string) string {
	for _, l := range strings.Split(transcript, "\n") {
		l = strings.TrimSpace(l)
		if l == "" {
			continue
		}
		if strings.HasPrefix(strings.ToUpper(l), "VIEW RECORDING") {
			return ""
		}
		return strings.TrimSpace(dateSuffixRe.ReplaceAllString(l, ""))
	}
	return ""
}
