-- +goose Up
-- Saran AI tipe "note": hal yang dibahas di transkrip tapi belum ada di MoM. Disetujui = masuk Catatan MoM.
ALTER TABLE mom_items DROP CONSTRAINT mom_items_type_check;
ALTER TABLE mom_items ADD CONSTRAINT mom_items_type_check CHECK (type IN ('decision', 'action', 'reference', 'note'));

-- +goose Down
DELETE FROM mom_items WHERE type = 'note';
ALTER TABLE mom_items DROP CONSTRAINT mom_items_type_check;
ALTER TABLE mom_items ADD CONSTRAINT mom_items_type_check CHECK (type IN ('decision', 'action', 'reference'));
