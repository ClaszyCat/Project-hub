-- +goose Up
-- Lampiran MoM pindah dari BYTEA ke folder file di server (UPLOAD_DIR), dan PDF diizinkan.
-- Isi lama dipindah ke disk oleh server saat start (lihat handler/storage.go), lalu data dikosongkan.
ALTER TABLE mom_attachments ALTER COLUMN data DROP NOT NULL;
ALTER TABLE mom_attachments ADD COLUMN storage_path TEXT;
ALTER TABLE mom_attachments DROP CONSTRAINT mom_attachments_content_type_check;
ALTER TABLE mom_attachments ADD CONSTRAINT mom_attachments_content_type_check
    CHECK (content_type IN ('image/png', 'image/jpeg', 'application/pdf'));
ALTER TABLE mom_attachments ADD CONSTRAINT mom_attachments_has_content
    CHECK (data IS NOT NULL OR storage_path IS NOT NULL);

-- +goose Down
-- Hanya bisa turun kalau semua file masih ada di kolom data.
DELETE FROM mom_attachments WHERE content_type = 'application/pdf';
ALTER TABLE mom_attachments DROP CONSTRAINT mom_attachments_has_content;
ALTER TABLE mom_attachments DROP CONSTRAINT mom_attachments_content_type_check;
ALTER TABLE mom_attachments ADD CONSTRAINT mom_attachments_content_type_check
    CHECK (content_type IN ('image/png', 'image/jpeg'));
ALTER TABLE mom_attachments DROP COLUMN storage_path;
ALTER TABLE mom_attachments ALTER COLUMN data SET NOT NULL;
