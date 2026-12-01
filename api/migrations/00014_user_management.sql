-- +goose Up
-- Kelola user oleh Admin: nonaktifkan (bukan hapus), password sementara wajib diganti,
-- dan password_changed_at untuk memutus sesi lama setelah reset password.
ALTER TABLE users ADD COLUMN disabled_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN password_changed_at TIMESTAMPTZ NOT NULL DEFAULT now();
-- Email unik tanpa memandang huruf besar/kecil (login juga memakai lower()).
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users (lower(email));

-- +goose Down
DROP INDEX IF EXISTS users_email_lower_key;
ALTER TABLE users DROP COLUMN password_changed_at;
ALTER TABLE users DROP COLUMN must_change_password;
ALTER TABLE users DROP COLUMN disabled_at;
