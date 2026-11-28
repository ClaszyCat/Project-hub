-- +goose Up
-- ID publik berupa UUID. Semua URL dan respons API memakai kolom uid;
-- id integer tetap dipakai di dalam DB untuk relasi (tidak pernah dikirim ke browser).
-- users.uid sudah ada sejak 00004.
ALTER TABLE projects       ADD COLUMN uid UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE moms           ADD COLUMN uid UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE mom_items      ADD COLUMN uid UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE document_links ADD COLUMN uid UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE;
ALTER TABLE services       ADD COLUMN uid UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE;

-- +goose Down
ALTER TABLE projects       DROP COLUMN uid;
ALTER TABLE moms           DROP COLUMN uid;
ALTER TABLE mom_items      DROP COLUMN uid;
ALTER TABLE document_links DROP COLUMN uid;
ALTER TABLE services       DROP COLUMN uid;
