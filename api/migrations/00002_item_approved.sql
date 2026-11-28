-- +goose Up
-- Status 'approved': PM sudah menyetujui item, tapi MoM belum diterbitkan.
-- Saat terbit, approved -> verified (baru masuk Overview & Decision History).
ALTER TABLE mom_items DROP CONSTRAINT mom_items_status_check;
ALTER TABLE mom_items ADD CONSTRAINT mom_items_status_check
    CHECK (status IN ('suggested', 'approved', 'verified', 'rejected'));

-- +goose Down
UPDATE mom_items SET status = 'suggested' WHERE status = 'approved';
ALTER TABLE mom_items DROP CONSTRAINT mom_items_status_check;
ALTER TABLE mom_items ADD CONSTRAINT mom_items_status_check
    CHECK (status IN ('suggested', 'verified', 'rejected'));
