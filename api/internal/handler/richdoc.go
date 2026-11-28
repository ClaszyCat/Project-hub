package handler

import (
	"encoding/json"
	"errors"
	"strings"
)

// Dokumen kaya Note MoM (Tiptap / ProseMirror JSON). Server memvalidasi struktur dengan
// daftar putih node & mark, lalu menurunkan teks polos untuk full-text search dan prompt AI.
// Browser tidak pernah mengirim teks polos sendiri.

const (
	maxDocBytes = 200 * 1024
	maxDocDepth = 12
)

type docNode struct {
	Type    string         `json:"type"`
	Attrs   map[string]any `json:"attrs,omitempty"`
	Content []docNode      `json:"content,omitempty"`
	Text    string         `json:"text,omitempty"`
	Marks   []docMark      `json:"marks,omitempty"`
}

type docMark struct {
	Type  string         `json:"type"`
	Attrs map[string]any `json:"attrs,omitempty"`
}

var allowedNodes = map[string]bool{
	"doc": true, "paragraph": true, "text": true, "heading": true, "bulletList": true, "orderedList": true,
	"listItem": true, "taskList": true, "taskItem": true, "blockquote": true, "codeBlock": true,
	"horizontalRule": true, "hardBreak": true,
}

var allowedMarks = map[string]bool{
	"bold": true, "italic": true, "underline": true, "strike": true, "code": true, "link": true, "highlight": true,
	"textStyle": true,
}

// Blok yang dipisah baris baru saat diubah jadi teks polos.
var blockNodes = map[string]bool{
	"paragraph": true, "heading": true, "listItem": true, "taskItem": true, "blockquote": true, "codeBlock": true,
	"horizontalRule": true,
}

var errBadDoc = errors.New("Format Note tidak valid")

// parseDoc memvalidasi dokumen dan mengembalikan JSON yang sudah dibersihkan + teks polosnya.
// raw kosong/null = dokumen kosong.
func parseDoc(raw json.RawMessage) (json.RawMessage, string, error) {
	if len(raw) == 0 || string(raw) == "null" {
		empty := docNode{Type: "doc", Content: []docNode{}}
		b, _ := json.Marshal(empty)
		return b, "", nil
	}
	if len(raw) > maxDocBytes {
		return nil, "", errors.New("Note terlalu panjang (maks 200KB)")
	}
	var d docNode
	if err := json.Unmarshal(raw, &d); err != nil || d.Type != "doc" {
		return nil, "", errBadDoc
	}
	if err := cleanNode(&d, 0); err != nil {
		return nil, "", err
	}
	b, err := json.Marshal(d)
	if err != nil {
		return nil, "", err
	}
	return b, docText(d), nil
}

func cleanNode(n *docNode, depth int) error {
	if depth > maxDocDepth || !allowedNodes[n.Type] {
		return errBadDoc
	}
	n.Attrs = cleanNodeAttrs(n.Type, n.Attrs)
	marks := n.Marks[:0]
	for _, m := range n.Marks {
		if !allowedMarks[m.Type] {
			continue // mark asing dibuang, teks tetap
		}
		m.Attrs = cleanMarkAttrs(m.Type, m.Attrs)
		if m.Type == "link" && m.Attrs == nil {
			continue // link tanpa URL aman dibuang
		}
		marks = append(marks, m)
	}
	n.Marks = marks
	if n.Type != "text" {
		n.Text = ""
	}
	for i := range n.Content {
		if err := cleanNode(&n.Content[i], depth+1); err != nil {
			return err
		}
	}
	return nil
}

func cleanNodeAttrs(typ string, a map[string]any) map[string]any {
	switch typ {
	case "heading":
		lvl, _ := a["level"].(float64)
		if lvl < 1 || lvl > 3 {
			lvl = 2
		}
		return map[string]any{"level": int(lvl)}
	case "taskItem":
		checked, _ := a["checked"].(bool)
		return map[string]any{"checked": checked}
	case "orderedList":
		start, _ := a["start"].(float64)
		if start < 1 || start > 9999 {
			start = 1
		}
		return map[string]any{"start": int(start)}
	case "paragraph":
		// "small" = teks kecil (dari pilihan ukuran di toolbar)
		if a["size"] == "small" {
			return map[string]any{"size": "small"}
		}
	}
	return nil
}

var highlightColors = map[string]bool{"yellow": true, "green": true, "blue": true, "red": true}

func cleanMarkAttrs(typ string, a map[string]any) map[string]any {
	switch typ {
	case "link":
		href, _ := a["href"].(string)
		href = strings.TrimSpace(href)
		if !isHTTPURL(href) {
			return nil
		}
		return map[string]any{"href": href, "target": "_blank", "rel": "noopener noreferrer nofollow"}
	case "highlight":
		c, _ := a["color"].(string)
		if !highlightColors[c] {
			c = "yellow"
		}
		return map[string]any{"color": c}
	}
	return nil
}

// docText: teks polos, satu baris per blok, item daftar diberi "- " dan checklist "[x] ".
func docText(d docNode) string {
	var b strings.Builder
	var walk func(n docNode, prefix string)
	walk = func(n docNode, prefix string) {
		switch n.Type {
		case "text":
			b.WriteString(n.Text)
			return
		case "hardBreak":
			b.WriteString("\n")
			return
		case "horizontalRule":
			b.WriteString("\n---\n")
			return
		}
		p := prefix
		switch n.Type {
		case "listItem":
			b.WriteString(prefix + "- ")
			p = prefix + "  "
		case "taskItem":
			mark := "[ ] "
			if c, _ := n.Attrs["checked"].(bool); c {
				mark = "[x] "
			}
			b.WriteString(prefix + mark)
			p = prefix + "  "
		}
		for i, ch := range n.Content {
			// Paragraf pertama di item daftar menyambung dengan penanda "- ".
			if (n.Type == "listItem" || n.Type == "taskItem") && i == 0 && ch.Type == "paragraph" {
				for _, t := range ch.Content {
					walk(t, p)
				}
				b.WriteString("\n")
				continue
			}
			walk(ch, p)
		}
		if blockNodes[n.Type] && n.Type != "listItem" && n.Type != "taskItem" {
			b.WriteString("\n")
		}
	}
	walk(d, "")
	// Rapikan baris kosong berlebih.
	lines := strings.Split(b.String(), "\n")
	out := make([]string, 0, len(lines))
	blank := 0
	for _, l := range lines {
		l = strings.TrimRight(l, " ")
		if l == "" {
			blank++
			if blank > 1 {
				continue
			}
		} else {
			blank = 0
		}
		out = append(out, l)
	}
	return strings.TrimSpace(strings.Join(out, "\n"))
}

// plainToDoc: teks polos -> dokumen (satu paragraf per baris). Untuk klien lama & data seed.
func plainToDoc(text string) json.RawMessage {
	d := docNode{Type: "doc", Content: []docNode{}}
	for _, line := range strings.Split(text, "\n") {
		if strings.TrimSpace(line) == "" {
			continue
		}
		d.Content = append(d.Content, docNode{Type: "paragraph", Content: []docNode{{Type: "text", Text: line}}})
	}
	b, _ := json.Marshal(d)
	return b
}
