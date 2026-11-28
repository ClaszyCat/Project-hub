-- +goose Up
-- Layanan dikelola Admin. Layanan yang diarsipkan tidak muncul di form proyek baru,
-- tapi tetap tampil di proyek lama yang sudah memakainya.
ALTER TABLE services
    ADD COLUMN sort_order  INT NOT NULL DEFAULT 0,
    ADD COLUMN archived_at TIMESTAMPTZ,
    ADD COLUMN created_at  TIMESTAMPTZ NOT NULL DEFAULT now();

-- Daftar layanan kantor. Yang belum ada ditambahkan.
INSERT INTO services (name, sort_order) VALUES
    ('Front End Dev', 1), ('UI/UX Design', 2), ('Graphic Design', 3), ('3D Design', 4), ('Motion Design', 5)
ON CONFLICT (name) DO UPDATE SET sort_order = EXCLUDED.sort_order;

-- Layanan lama yang bukan layanan kantor: pindahkan ke padanannya kalau ada, lalu arsipkan.
-- Website Development -> Front End Dev, Mobile App Design -> UI/UX Design, Branding -> Graphic Design.
INSERT INTO project_services (project_id, service_id)
SELECT ps.project_id, n.id
FROM project_services ps
JOIN services o ON o.id = ps.service_id
JOIN services n ON n.name = CASE o.name
    WHEN 'Website Development' THEN 'Front End Dev'
    WHEN 'Mobile App Design'   THEN 'UI/UX Design'
    WHEN 'Branding'            THEN 'Graphic Design' END
ON CONFLICT DO NOTHING;

DELETE FROM project_services ps USING services o
WHERE o.id = ps.service_id AND o.name IN ('Website Development', 'Mobile App Design', 'Branding');

UPDATE services SET archived_at = now(), sort_order = 100
WHERE name IN ('Website Development', 'Mobile App Design', 'Branding');

-- +goose Down
UPDATE services SET archived_at = NULL;
ALTER TABLE services DROP COLUMN sort_order, DROP COLUMN archived_at, DROP COLUMN created_at;
