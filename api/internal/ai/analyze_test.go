package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

// fakeLLM meniru server OpenAI-compatible. replies dipakai berurutan untuk tiap /chat/completions.
func fakeLLM(t *testing.T, rejectResponseFormat bool, replies ...string) (*httptest.Server, *int32) {
	t.Helper()
	var calls int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("Authorization"); got != "Bearer kunci" {
			t.Errorf("Authorization = %q", got)
		}
		switch r.URL.Path {
		case "/v1/models":
			w.Write([]byte(`{"object":"list","data":[{"id":"model-otomatis"},{"id":"model-lain"}]}`))
		case "/v1/chat/completions":
			var req map[string]any
			json.NewDecoder(r.Body).Decode(&req)
			if req["model"] != "model-otomatis" {
				t.Errorf("model = %v", req["model"])
			}
			if stream, ok := req["stream"]; !ok || stream != false {
				t.Errorf("stream harus dikirim false, dapat %v", req["stream"])
			}
			if _, has := req["response_format"]; has && rejectResponseFormat {
				w.WriteHeader(http.StatusBadRequest)
				w.Write([]byte(`{"error":{"message":"response_format is not supported"}}`))
				return
			}
			n := atomic.AddInt32(&calls, 1)
			reply := replies[len(replies)-1]
			if int(n) <= len(replies) {
				reply = replies[n-1]
			}
			b, _ := json.Marshal(map[string]any{
				"choices": []any{map[string]any{"message": map[string]any{"role": "assistant", "content": reply}}},
			})
			w.Write(b)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	return srv, &calls
}

const good = `{"decisions":[{"title":"Font utama diganti ke Inter","reason":"","conflictsWithId":7},
 {"title":"Ikon outline 1.5px","reason":"konsisten dengan Inter","conflictsWithId":999}],
 "references":[{"label":"Figma","url":"https://figma.com/file/x"},{"label":"bukan url","url":"figma"}],
 "warnings":[{"type":"missing_from_mom","message":"Dark mode ditunda","ref":"[14:32]"},
  {"type":"no_due_date","message":"dibuang","ref":""}]}`

var input = Input{Note: "Font ganti Inter", Past: []PastDecision{{ID: 7, Title: "Font tetap Manrope"}}}

func TestAnalyzeAutoModelAndValidation(t *testing.T) {
	srv, calls := fakeLLM(t, false, good)
	c := New(srv.URL+"/v1/", "kunci", "")

	out, model, _, err := c.Analyze(context.Background(), input)
	if err != nil {
		t.Fatal(err)
	}
	if model != "model-otomatis" {
		t.Errorf("model = %q", model)
	}
	if *calls != 1 {
		t.Errorf("calls = %d", *calls)
	}
	if len(out.Decisions) != 2 || out.Decisions[0].ConflictsWithID == nil || *out.Decisions[0].ConflictsWithID != 7 {
		t.Errorf("decisions = %+v", out.Decisions)
	}
	if out.Decisions[1].ConflictsWithID != nil {
		t.Error("ID konflik yang tidak dikirim harus dibuang")
	}
	if len(out.References) != 1 {
		t.Errorf("references = %+v", out.References)
	}
	if len(out.Warnings) != 1 || out.Warnings[0].Type != "missing_from_mom" {
		t.Errorf("warnings = %+v", out.Warnings)
	}
}

func TestAnalyzeRetriesOnceOnBadJSON(t *testing.T) {
	srv, calls := fakeLLM(t, false, "maaf, ini bukan json", "```json\n"+good+"\n```")
	out, _, _, err := New(srv.URL+"/v1", "kunci", "").Analyze(context.Background(), input)
	if err != nil {
		t.Fatal(err)
	}
	if *calls != 2 || len(out.Decisions) != 2 {
		t.Errorf("calls = %d, decisions = %d", *calls, len(out.Decisions))
	}
}

func TestAnalyzeFailsAfterTwoBadReplies(t *testing.T) {
	srv, calls := fakeLLM(t, false, "rusak", "masih rusak")
	_, _, raw, err := New(srv.URL+"/v1", "kunci", "").Analyze(context.Background(), input)
	if err == nil || !strings.Contains(err.Error(), "2 percobaan") {
		t.Fatalf("err = %v", err)
	}
	if *calls != 2 || raw != "masih rusak" {
		t.Errorf("calls = %d, raw = %q", *calls, raw)
	}
}

func TestAnalyzeFallsBackWithoutResponseFormat(t *testing.T) {
	srv, _ := fakeLLM(t, true, good)
	if _, _, _, err := New(srv.URL+"/v1", "kunci", "").Analyze(context.Background(), input); err != nil {
		t.Fatal(err)
	}
}

func TestUserPromptListsPastDecisions(t *testing.T) {
	p := userPrompt(Input{
		Past:        []PastDecision{{ID: 7, Title: "Font tetap Manrope", Date: "2026-10-29", MomTitle: "MoM 1"}},
		ScopeOfWork: []SowTask{{Assignee: "Dewi", Task: "Rapikan tabel"}},
	})
	for _, want := range []string{"[id=7] Font tetap Manrope", "Dewi: Rapikan tabel (tanpa tenggat)", "TRANSKRIP FATHOM: (tidak ada)"} {
		if !strings.Contains(p, want) {
			t.Errorf("prompt tidak berisi %q", want)
		}
	}
}

func TestParseDropsFathomRecordingLink(t *testing.T) {
	out, err := parse(`{"title":"Rapat","scopeOfWork":[{"assignee":"Rakha","task":"Revisi","dueDate":"besok"}],
	  "references":[{"label":"Rekaman","url":"https://fathom.video/share/abc"},{"label":"Figma","url":"https://figma.com/f"}]}`, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(out.References) != 1 || out.References[0].Label != "Figma" {
		t.Errorf("references = %+v", out.References)
	}
	if out.Title != "Rapat" || len(out.ScopeOfWork) != 1 || out.ScopeOfWork[0].DueDate != "" {
		t.Errorf("template = %q %+v", out.Title, out.ScopeOfWork)
	}
}

func TestParseKeepsAndClipsQuote(t *testing.T) {
	long := strings.Repeat("kata ", 80)
	out, err := parse(`{"decisions":[{"title":"A","reason":"","conflictsWithId":null,"quote":"  \"disepakati   A\"  "},
	  {"title":"B","reason":"","conflictsWithId":null,"quote":"`+long+`"}],
	  "scopeOfWork":[{"assignee":"Rakha","task":"T","dueDate":"","quote":"Rakha revisi besok"}]}`, nil)
	if err != nil {
		t.Fatal(err)
	}
	if out.Decisions[0].Quote != "disepakati A" {
		t.Errorf("quote = %q", out.Decisions[0].Quote)
	}
	if r := []rune(out.Decisions[1].Quote); len(r) != 201 {
		t.Errorf("quote panjang = %d", len(r))
	}
	if out.ScopeOfWork[0].Quote != "Rakha revisi besok" {
		t.Errorf("task quote = %q", out.ScopeOfWork[0].Quote)
	}
}
