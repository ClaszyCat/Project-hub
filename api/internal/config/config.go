package config

import "os"

type Config struct {
	Port         string
	DatabaseURL  string
	JWTSecret    string
	CookieSecure bool
	StaticDir    string // diisi di production supaya Fiber menyajikan build React
	LLMBaseURL   string // endpoint OpenAI-compatible, mis. https://host/v1
	LLMAPIKey    string
	LLMModel     string // kosong = pakai model pertama dari GET {base}/models
	UploadDir    string // folder file lampiran (foto/PDF MoM)
	// Header berisi IP asli pengunjung dari reverse proxy, mis. "CF-Connecting-IP" (Cloudflare).
	TrustProxyHeader string
}

func Load() Config {
	return Config{
		Port:             get("PORT", "8080"),
		DatabaseURL:      get("DATABASE_URL", "postgres://projecthub:projecthub@localhost:5433/projecthub?sslmode=disable"),
		JWTSecret:        get("JWT_SECRET", "dev-secret-ganti-di-production"),
		CookieSecure:     os.Getenv("COOKIE_SECURE") == "true",
		StaticDir:        os.Getenv("STATIC_DIR"),
		LLMBaseURL:       os.Getenv("LLM_BASE_URL"),
		LLMAPIKey:        os.Getenv("LLM_API_KEY"),
		LLMModel:         os.Getenv("LLM_MODEL"),
		UploadDir:        get("UPLOAD_DIR", "uploads"),
		TrustProxyHeader: os.Getenv("TRUST_PROXY_HEADER"),
	}
}

func get(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}
