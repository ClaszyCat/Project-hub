-- +goose Up
-- Pengaturan aplikasi yang bisa diubah Admin tanpa restart (mis. koneksi LLM).
-- Nilai di sini mengalahkan .env; kosong/tidak ada = pakai .env.
CREATE TABLE app_settings (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_by BIGINT REFERENCES users(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE IF EXISTS app_settings;
