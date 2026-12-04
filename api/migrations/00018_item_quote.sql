-- +goose Up
-- Kutipan singkat dari transkrip yang menjadi dasar saran AI (ditampilkan di kartu review).
ALTER TABLE mom_items ADD COLUMN quote TEXT;

-- +goose Down
ALTER TABLE mom_items DROP COLUMN quote;
