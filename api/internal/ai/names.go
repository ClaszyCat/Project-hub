package ai

import (
	"regexp"
	"strings"
	"unicode"
)

var (
	parenRe  = regexp.MustCompile(`\([^)]*\)`)
	prefixRe = regexp.MustCompile(`^[\d_\-.\s]+`) // "424_RAFIDHIYA" -> "RAFIDHIYA"
)

// CleanSpeaker merapikan nama pembicara dari transkrip Fathom:
// "424_RAFIDHIYA BAGUS FARIZKI (webmail.umm.ac.id)" -> "Rafidhiya Bagus Farizki".
func CleanSpeaker(s string) string {
	s = parenRe.ReplaceAllString(s, "")
	s = prefixRe.ReplaceAllString(strings.TrimSpace(s), "")
	s = strings.Join(strings.Fields(strings.ReplaceAll(s, "_", " ")), " ")
	if s == strings.ToUpper(s) {
		// Nama huruf besar semua -> Title Case
		words := strings.Fields(strings.ToLower(s))
		for i, w := range words {
			r := []rune(w)
			r[0] = unicode.ToUpper(r[0])
			words[i] = string(r)
		}
		s = strings.Join(words, " ")
	}
	return s
}

func nameTokens(s string) []string {
	s = strings.ToLower(CleanSpeaker(s))
	return strings.FieldsFunc(s, func(r rune) bool { return !unicode.IsLetter(r) })
}

// tokenMatch: sama persis, atau beda satu huruf di akhir untuk nama >= 4 huruf ("yovii" ~ "yovi").
func tokenMatch(a, b string) bool {
	if a == b {
		return true
	}
	if len(a) < 4 || len(b) < 4 {
		return false
	}
	if len(a) > len(b) {
		a, b = b, a
	}
	return len(b)-len(a) == 1 && strings.HasPrefix(b, a)
}

// MatchMember mengembalikan indeks anggota yang namanya cocok dengan name, atau -1.
// Nama lengkap sama diutamakan; selain itu cocok kalau ada kata nama yang sama
// (mis. "Rakha Labib Ramadhan" ~ "Rakha"). Kalau lebih dari satu anggota cocok, -1 (ambigu).
func MatchMember(name string, members []string) int {
	nt := nameTokens(name)
	if len(nt) == 0 {
		return -1
	}
	full := strings.Join(nt, " ")
	for i, m := range members {
		if strings.Join(nameTokens(m), " ") == full {
			return i
		}
	}
	found := -1
	for i, m := range members {
		hit := false
		for _, a := range nameTokens(m) {
			for _, b := range nt {
				if len(a) >= 3 && len(b) >= 3 && tokenMatch(a, b) {
					hit = true
				}
			}
		}
		if hit {
			if found >= 0 {
				return -1
			}
			found = i
		}
	}
	return found
}
