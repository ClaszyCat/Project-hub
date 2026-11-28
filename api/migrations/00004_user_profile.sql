-- +goose Up
-- Data profil user. ID Pegawai, Grade, dan Divisi hanya diubah Admin.
-- Foto disimpan di DB (maks 250KB) supaya tidak perlu storage file terpisah.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE users
    ADD COLUMN uid          UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    ADD COLUMN birth_date   DATE,
    ADD COLUMN employee_id  TEXT UNIQUE,
    ADD COLUMN grade        TEXT,
    ADD COLUMN division     TEXT,
    ADD COLUMN avatar       BYTEA,
    ADD COLUMN avatar_type  TEXT CHECK (avatar_type IN ('image/png', 'image/jpeg')),
    ADD COLUMN updated_at   TIMESTAMPTZ NOT NULL DEFAULT now();

-- +goose Down
ALTER TABLE users
    DROP COLUMN uid, DROP COLUMN birth_date, DROP COLUMN employee_id, DROP COLUMN grade,
    DROP COLUMN division, DROP COLUMN avatar, DROP COLUMN avatar_type, DROP COLUMN updated_at;
