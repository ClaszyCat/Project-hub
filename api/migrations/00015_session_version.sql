-- +goose Up
-- Versi sesi: naik setiap password diganti/di-reset. JWT menyimpan versi saat login;
-- sesi dengan versi lama ditolak (lebih tepat daripada membandingkan waktu per detik).
ALTER TABLE users ADD COLUMN session_version INT NOT NULL DEFAULT 1;

-- +goose Down
ALTER TABLE users DROP COLUMN session_version;
