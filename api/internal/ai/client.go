// Package ai memanggil LLM lewat API yang kompatibel dengan OpenAI
// (POST {base}/chat/completions, GET {base}/models).
package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

// ErrNotConfigured: LLM_BASE_URL kosong.
var ErrNotConfigured = errors.New("AI belum dikonfigurasi (LLM_BASE_URL kosong)")

type Client struct {
	baseURL string
	apiKey  string
	http    *http.Client

	mu    sync.Mutex
	model string // dari LLM_MODEL, atau hasil deteksi pertama dari /models
}

// New: baseURL "mock" = jawaban buatan tanpa memanggil LLM (untuk dev tanpa API key).
func New(baseURL, apiKey, model string) *Client {
	return &Client{
		baseURL: strings.TrimRight(strings.TrimSpace(baseURL), "/"),
		apiKey:  strings.TrimSpace(apiKey),
		model:   strings.TrimSpace(model),
		http:    &http.Client{Timeout: 120 * time.Second}, // batas per analisis diatur oleh handler (context)
	}
}

func (c *Client) IsMock() bool { return c.baseURL == "mock" }

// Model mengembalikan nama model; kalau belum diset, ambil model pertama dari GET /models.
func (c *Client) Model(ctx context.Context) (string, error) {
	if c.baseURL == "" {
		return "", ErrNotConfigured
	}
	if c.IsMock() {
		return "mock", nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.model != "" {
		return c.model, nil
	}
	models, err := c.ListModels(ctx)
	if err != nil {
		return "", err
	}
	if len(models) == 0 {
		return "", errors.New("GET /models tidak mengembalikan model")
	}
	c.model = models[0]
	return c.model, nil
}

// ListModels: daftar ID model dari GET {base}/models.
func (c *Client) ListModels(ctx context.Context) ([]string, error) {
	if c.baseURL == "" {
		return nil, ErrNotConfigured
	}
	if c.IsMock() {
		return []string{"mock"}, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/models", nil)
	if err != nil {
		return nil, err
	}
	c.auth(req)
	res, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("gagal menghubungi %s: %w", c.baseURL, err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GET /models: HTTP %d: %s", res.StatusCode, snippet(body))
	}
	var out struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return nil, fmt.Errorf("respons /models tidak dikenali: %s", snippet(body))
	}
	ids := make([]string, 0, len(out.Data))
	for _, m := range out.Data {
		if m.ID != "" {
			ids = append(ids, m.ID)
		}
	}
	return ids, nil
}

type message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type chatRequest struct {
	Model       string    `json:"model"`
	Messages    []message `json:"messages"`
	Temperature float64   `json:"temperature"`
	// Stream false eksplisit: sebagian proxy OpenAI-compatible default-nya streaming (SSE).
	Stream         bool `json:"stream"`
	ResponseFormat *struct {
		Type string `json:"type"`
	} `json:"response_format,omitempty"`
}

// errResponseFormat: server menolak response_format (tidak semua server OpenAI-compatible mendukungnya).
var errResponseFormat = errors.New("response_format tidak didukung")

// chat mengirim percakapan dan mengembalikan isi teks jawaban.
func (c *Client) chat(ctx context.Context, model string, msgs []message, jsonMode bool) (string, error) {
	body := chatRequest{Model: model, Messages: msgs, Temperature: 0.2}
	if jsonMode {
		body.ResponseFormat = &struct {
			Type string `json:"type"`
		}{Type: "json_object"}
	}
	buf, err := json.Marshal(body)
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/chat/completions", bytes.NewReader(buf))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	c.auth(req)

	res, err := c.http.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if res.StatusCode != http.StatusOK {
		if jsonMode && res.StatusCode == http.StatusBadRequest && strings.Contains(strings.ToLower(string(raw)), "response_format") {
			return "", errResponseFormat
		}
		return "", fmt.Errorf("HTTP %d: %s", res.StatusCode, snippet(raw))
	}
	var out struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(raw, &out); err != nil || len(out.Choices) == 0 {
		return "", fmt.Errorf("respons LLM tidak dikenali: %s", snippet(raw))
	}
	return out.Choices[0].Message.Content, nil
}

func (c *Client) auth(req *http.Request) {
	if c.apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+c.apiKey)
	}
}

func snippet(b []byte) string {
	s := strings.TrimSpace(string(b))
	if len(s) > 300 {
		s = s[:300] + "…"
	}
	return s
}
