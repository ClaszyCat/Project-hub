-- +goose Up
-- Klien hanya diisi untuk proyek bervisibilitas "client"; proyek internal/restricted boleh tanpa klien.
ALTER TABLE projects ALTER COLUMN client_id DROP NOT NULL;

-- +goose Down
-- Proyek tanpa klien diberi klien penampung supaya NOT NULL bisa dipasang lagi.
INSERT INTO clients (name) VALUES ('(tanpa klien)') ON CONFLICT (name) DO NOTHING;
UPDATE projects SET client_id = (SELECT id FROM clients WHERE name = '(tanpa klien)') WHERE client_id IS NULL;
ALTER TABLE projects ALTER COLUMN client_id SET NOT NULL;
