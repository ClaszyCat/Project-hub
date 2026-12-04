-- +goose Up
-- MoM tidak lagi berversi: setiap MoM hanya punya satu isi yang diedit langsung.
-- Tabel mom_versions tetap dipakai (satu baris per MoM) supaya log AI & item tidak berubah bentuk.
-- Versi lama dilebur: referensi dipindah ke versi terbaru, lalu versi lama dihapus,
-- dan versi terbaru diberi nomor 1.
UPDATE mom_items i SET mom_version_id = cur.id
FROM mom_versions old
JOIN moms m ON m.id = old.mom_id
JOIN mom_versions cur ON cur.mom_id = m.id AND cur.version = m.current_version
WHERE i.mom_version_id = old.id AND old.id <> cur.id;

UPDATE ai_runs r SET mom_version_id = cur.id
FROM mom_versions old
JOIN moms m ON m.id = old.mom_id
JOIN mom_versions cur ON cur.mom_id = m.id AND cur.version = m.current_version
WHERE r.mom_version_id = old.id AND old.id <> cur.id;

DELETE FROM mom_versions v USING moms m
WHERE v.mom_id = m.id AND v.version <> m.current_version;

UPDATE mom_versions SET version = 1 WHERE version <> 1;
UPDATE moms SET current_version = 1 WHERE current_version <> 1;

-- +goose Down
SELECT 1;
