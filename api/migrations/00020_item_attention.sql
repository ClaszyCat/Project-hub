-- +goose Up
-- Saran AI yang perlu perhatian khusus, mis. task yang dibahas di transkrip tapi belum ada di Scope of Work
-- ('missing_from_mom'). Tampil di bagian "Perlu perhatian" pada review hasil AI.
ALTER TABLE mom_items ADD COLUMN attention TEXT;

-- +goose Down
ALTER TABLE mom_items DROP COLUMN attention;
