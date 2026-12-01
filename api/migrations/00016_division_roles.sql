-- +goose Up
-- Role global "staf" diganti role per divisi. Akses proyek sama seperti staf dulu
-- (hanya proyek tempat dia jadi anggota), kecuali BOD yang membaca semua proyek.
-- PM & Admin tetap seperti sebelumnya.
ALTER TABLE users DROP CONSTRAINT users_role_check;
UPDATE users SET role = 'fed' WHERE role = 'staf';
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN (
    'admin', 'pm', 'fed', 'bd', 'gd', 'mg', '3d', 'uiux', 'hr', 'sosmed', 'bod'));

-- Proyek internal tidak lagi terbuka untuk semua karyawan: hanya anggota, PM, Admin, BOD.
-- (Lihat handler/access.go.) Tidak ada perubahan data.

-- +goose Down
ALTER TABLE users DROP CONSTRAINT users_role_check;
UPDATE users SET role = 'staf' WHERE role NOT IN ('admin', 'pm');
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'pm', 'staf'));
