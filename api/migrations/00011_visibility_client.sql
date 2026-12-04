-- +goose Up
-- Visibilitas "client": proyek untuk klien eksternal. Aksesnya sama dengan restricted
-- (hanya anggota proyek & admin); semua aturan akses memeriksa visibility = 'internal'.
ALTER TABLE projects DROP CONSTRAINT projects_visibility_check;
ALTER TABLE projects ADD CONSTRAINT projects_visibility_check
    CHECK (visibility IN ('internal', 'restricted', 'client'));

-- +goose Down
UPDATE projects SET visibility = 'restricted' WHERE visibility = 'client';
ALTER TABLE projects DROP CONSTRAINT projects_visibility_check;
ALTER TABLE projects ADD CONSTRAINT projects_visibility_check
    CHECK (visibility IN ('internal', 'restricted'));
