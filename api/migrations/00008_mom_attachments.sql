-- +goose Up
-- Foto pendukung MoM (screenshot, foto whiteboard, dll). Disimpan di DB (maks 2MB/foto,
-- 20 foto/MoM) supaya tidak perlu storage/volume tambahan di Docker.
-- Tidak ikut versi MoM: lampiran berlaku untuk MoM, bukan per versi.
CREATE TABLE mom_attachments (
    id           BIGSERIAL PRIMARY KEY,
    uid          UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    mom_id       BIGINT NOT NULL REFERENCES moms(id) ON DELETE CASCADE,
    project_id   BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    filename     TEXT NOT NULL,
    content_type TEXT NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg')),
    size_bytes   INT NOT NULL,
    width        INT,
    height       INT,
    caption      TEXT NOT NULL DEFAULT '',
    data         BYTEA NOT NULL,
    uploaded_by  BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_mom_attachments_mom ON mom_attachments(mom_id, created_at);

-- +goose Down
DROP TABLE IF EXISTS mom_attachments;
