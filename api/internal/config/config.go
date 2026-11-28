package config

import "os"

type Config struct {
	Port         string
	DatabaseURL  string
	JWTSecret    string
	CookieSecure bool
	StaticDir    string // diisi di production supaya Fiber menyajikan build React
	LLMAPIKey    string
	LLMModel     string
}

func Load() Config {
	return Config{
		Port:         get("PORT", "8080"),
		DatabaseURL:  get("DATABASE_URL", "postgres://projecthub:projecthub@localhost:5433/projecthub?sslmode=disable"),
		JWTSecret:    get("JWT_SECRET", "dev-secret-ganti-di-production"),
		CookieSecure: os.Getenv("COOKIE_SECURE") == "true",
		StaticDir:    os.Getenv("STATIC_DIR"),
		LLMAPIKey:    os.Getenv("LLM_API_KEY"),
		LLMModel:     os.Getenv("LLM_MODEL"),
	}
}

func get(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}
