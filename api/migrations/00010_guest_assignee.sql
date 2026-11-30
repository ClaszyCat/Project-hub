-- +goose Up
-- PIC Scope of Work boleh orang tanpa akun (nama dari transkrip Fathom).
-- assignee_id NULL + assignee_name terisi = PIC tamu.
ALTER TABLE mom_items ADD COLUMN assignee_name TEXT;

-- +goose Down
ALTER TABLE mom_items DROP COLUMN assignee_name;
