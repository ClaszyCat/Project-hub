package handler

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestParseDocTextAndClean(t *testing.T) {
	raw := `{"type":"doc","content":[
	  {"type":"heading","attrs":{"level":9},"content":[{"type":"text","text":"Keputusan"}]},
	  {"type":"paragraph","content":[
	    {"type":"text","text":"Font ganti ke ","marks":[{"type":"bold"},{"type":"evilMark"}]},
	    {"type":"text","text":"Inter","marks":[{"type":"link","attrs":{"href":"javascript:alert(1)"}}]}
	  ]},
	  {"type":"bulletList","content":[
	    {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Ikon outline"}]}]},
	    {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Lihat Figma","marks":[{"type":"link","attrs":{"href":"https://figma.com/x"}}]}]}]}
	  ]},
	  {"type":"taskList","content":[
	    {"type":"taskItem","attrs":{"checked":true},"content":[{"type":"paragraph","content":[{"type":"text","text":"Kirim aset"}]}]}
	  ]}
	]}`
	clean, text, err := parseDoc(json.RawMessage(raw))
	if err != nil {
		t.Fatal(err)
	}
	want := "Keputusan\nFont ganti ke Inter\n- Ikon outline\n- Lihat Figma\n[x] Kirim aset"
	if text != want {
		t.Errorf("text =\n%q\nwant\n%q", text, want)
	}
	s := string(clean)
	for _, bad := range []string{"evilMark", "javascript:", `"level":9`} {
		if strings.Contains(s, bad) {
			t.Errorf("dokumen bersih masih berisi %q", bad)
		}
	}
	if !strings.Contains(s, `"level":2`) || !strings.Contains(s, "https://figma.com/x") {
		t.Errorf("heading/link sah hilang: %s", s)
	}
}

func TestParseDocRejects(t *testing.T) {
	for name, raw := range map[string]string{
		"bukan doc":  `{"type":"paragraph"}`,
		"node asing": `{"type":"doc","content":[{"type":"iframe"}]}`,
		"bukan json": `{"type":`,
	} {
		if _, _, err := parseDoc(json.RawMessage(raw)); err == nil {
			t.Errorf("%s: harus ditolak", name)
		}
	}
	if _, text, err := parseDoc(nil); err != nil || text != "" {
		t.Errorf("kosong: text=%q err=%v", text, err)
	}
}
