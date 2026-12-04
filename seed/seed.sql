-- Data demo Project Hub. SEMUA DATA FIKTIF — jangan isi data klien asli.
-- Jalankan: make seed   (API harus sudah jalan supaya migrasi sudah dibuat)
-- Password semua akun: password123
-- Aman dijalankan ulang: semua tabel dikosongkan dulu, ID mulai dari 1 lagi.

BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Pengaturan Admin (koneksi LLM) bukan data demo: simpan dulu, karena TRUNCATE users CASCADE
-- ikut mengosongkan app_settings (kolom updated_by mengacu ke users).
CREATE TEMP TABLE keep_settings ON COMMIT DROP AS SELECT key, value FROM app_settings;

TRUNCATE comments, mom_attachments, document_links, ai_runs, mom_items, mom_versions, moms,
         project_members, project_services, services, projects, clients, users
         RESTART IDENTITY CASCADE;

-- Users: 1 Admin, 2 Rina (PM), 3 Bima (UI/UX), 4 Dewi (UI/UX)
-- Akun tim: 5 Yovi (PM), 6 Azka (FED), 7 Jihan (FED)
-- Role global: admin, pm, bod, fed, uiux, gd, mg, 3d, bd, hr, sosmed. Role di project_members tetap pm/staf.
INSERT INTO users (name, email, password_hash, role) VALUES
  ('Admin Dipa Inhouse',     'admin@dipainhouse.com', crypt('password123', gen_salt('bf', 10)), 'admin'),
  ('Rina Pratama',   'rina@dipainhouse.com',  crypt('password123', gen_salt('bf', 10)), 'pm'),
  ('Bima Santoso',   'bima@dipainhouse.com',  crypt('password123', gen_salt('bf', 10)), 'uiux'),
  ('Dewi Anggraini', 'dewi@dipainhouse.com',  crypt('password123', gen_salt('bf', 10)), 'uiux'),
  ('Yovi',           'yovi@dipainhouse.com',  crypt('password123', gen_salt('bf', 10)), 'pm'),
  ('Azka',           'azka@dipainhouse.com',  crypt('password123', gen_salt('bf', 10)), 'fed'),
  ('Jihan',          'jihan@dipainhouse.com', crypt('password123', gen_salt('bf', 10)), 'fed');

-- Data profil (ID Pegawai, Grade, Divisi diisi Admin)
UPDATE users u SET employee_id = v.eid, grade = v.grade, division = v.div, birth_date = v.bd::date
FROM (VALUES
  ('admin@dipainhouse.com', 'DP2401001', 'Senior', 'Business', NULL),
  ('rina@dipainhouse.com',  'DP2402015', 'Senior', 'PM',       '1994-06-12'),
  ('bima@dipainhouse.com',  'DP2403022', 'Middle', 'UI/UX Design', '1998-03-04'),
  ('dewi@dipainhouse.com',  'DP2405031', 'Junior', 'UI/UX Design', '2000-09-21'),
  ('yovi@dipainhouse.com',  'DP2601064', NULL,     'PM',       '2002-02-14'),
  ('azka@dipainhouse.com',  'DP2601065', 'Junior', 'Frontend', NULL),
  ('jihan@dipainhouse.com', 'DP2601066', 'Junior', 'QA',       NULL)
) AS v(email, eid, grade, div, bd)
WHERE u.email = v.email;

INSERT INTO clients (name) VALUES
  ('Nexa Financial Services'), ('Arunika Creative'), ('PT Senja Nusantara'),
  ('Yayasan Cakra'), ('Lumina Beauty');

-- Layanan kantor (Admin bisa menambah/mengarsipkan di Dashboard Admin -> Layanan)
INSERT INTO services (name, sort_order) VALUES
  ('Front End Dev', 1), ('UI/UX Design', 2), ('Graphic Design', 3), ('3D Design', 4), ('Motion Design', 5);

-- Proyek 1..5
INSERT INTO projects (client_id, name, description, status, visibility, created_by, updated_at) VALUES
  (1, 'Nexa Finance', 'Perancangan ulang aplikasi dan website portal investasi. Fokus pada onboarding nasabah baru, dashboard portofolio, dan konsistensi sistem desain lintas platform.', 'aktif', 'internal', 2, now() - interval '30 days'),
  (2, 'Studio Arunika', 'Identitas brand baru dan website company profile untuk studio kreatif.', 'aktif', 'restricted', 2, now() - interval '30 days'),
  (3, 'Kopi Senja App', 'Desain aplikasi pemesanan kopi: menu, keranjang, dan program loyalitas.', 'aktif', 'internal', 2, now() - interval '30 days'),
  (4, 'Portal Edukasi Cakra', 'Website portal kelas daring untuk yayasan pendidikan.', 'selesai', 'internal', 1, now() - interval '60 days'),
  (5, 'Lumina Skincare', 'Redesain e-commerce produk perawatan kulit.', 'ditunda', 'internal', 2, now() - interval '60 days');

-- Nexa: UI/UX + FE · Arunika: Graphic + Motion + FE · Kopi Senja: UI/UX + 3D · Cakra: FE · Lumina: UI/UX
INSERT INTO project_services (project_id, service_id) VALUES
  (1, 2), (1, 1), (2, 3), (2, 5), (2, 1), (3, 2), (3, 4), (4, 1), (5, 2);

-- Bima jadi PM di Kopi Senja (role proyek bisa beda dengan role global)
INSERT INTO project_members (project_id, user_id, role) VALUES
  (1, 2, 'pm'), (1, 3, 'staf'), (1, 4, 'staf'),
  (2, 2, 'pm'),
  (3, 3, 'pm'), (3, 2, 'staf'),
  (4, 4, 'pm'),
  (5, 2, 'pm'),
  -- Akun tim: Yovi PM di Nexa Finance & Studio Arunika (restricted); Azka & Jihan staf di keduanya
  (1, 5, 'pm'), (1, 6, 'staf'), (1, 7, 'staf'),
  (2, 5, 'pm'), (2, 6, 'staf'), (2, 7, 'staf');

-- MoM (id 1..9)
INSERT INTO moms (project_id, title, meeting_date, status, fathom_url, created_by, published_by, published_at, updated_at) VALUES
  (1, 'MoM Review Desain 1',   (now() - interval '30 days')::date, 'published', 'https://fathom.video/share/demo-1', 2, 2, now() - interval '30 days', now() - interval '30 days'),
  (1, 'MoM Review Desain 2',   (now() - interval '23 days')::date, 'published', 'https://fathom.video/share/demo-2', 2, 2, now() - interval '23 days', now() - interval '23 days'),
  (1, 'MoM Kick-off Revisi',   (now() - interval '16 days')::date, 'published', 'https://fathom.video/share/demo-3', 2, 2, now() - interval '16 days', now() - interval '16 days'),
  (1, 'MoM Review Desain 3',   now()::date,                        'review',    'https://fathom.video/share/demo-4', 2, NULL, NULL, now() - interval '2 hours'),
  (2, 'MoM Brand Direction',   (now() - interval '1 day')::date,   'published', NULL, 2, 2, now() - interval '1 day', now() - interval '1 day'),
  (3, 'MoM Flow Order',        (now() - interval '3 days')::date,  'review',    NULL, 3, NULL, NULL, now() - interval '3 days'),
  (4, 'MoM Serah Terima',      (now() - interval '14 days')::date, 'published', NULL, 4, 4, now() - interval '14 days', now() - interval '14 days'),
  (5, 'MoM Hold Proyek',       (now() - interval '32 days')::date, 'published', NULL, 2, 2, now() - interval '32 days', now() - interval '32 days'),
  (1, 'MoM Sprint QA',         now()::date,                        'draft',     NULL, 2, NULL, NULL, now() - interval '5 hours');

INSERT INTO mom_versions (mom_id, version, participants, scope_of_work, note, created_by) VALUES
  (1, 1, '[{"userId":2},{"userId":3},{"userId":4}]', '[]', 'Warna aksen pakai biru #2F5BD3. Grafik portofolio wajib ada alternatif tabel, request tim kepatuhan klien.', 2),
  (2, 1, '[{"userId":2},{"userId":3},{"userId":4}]', '[]', 'Aksen ganti ke hijau tua, biru terlalu mirip kompetitor utama klien.', 2),
  (3, 1, '[{"userId":2},{"userId":3},{"userId":4}]', '[]', 'Onboarding dipangkas jadi 3 langkah, 40% calon nasabah drop di verifikasi dokumen.', 2),
  (4, 1, '[{"userId":2},{"userId":3},{"userId":4}]',
         '[{"assigneeId":3,"task":"Ekspor aset ikon outline ke Figma library","dueDate":null},{"assigneeId":4,"task":"Rapikan komponen tabel portofolio","dueDate":null}]',
         'Ikon pakai outline 1.5px biar konsisten sama Inter. Font utama ganti ke Inter. Review berikutnya Selasa.', 2),
  (5, 1, '[]', '[]', 'Arah brand: hangat, editorial.', 2),
  (6, 1, '[]', '[]', 'Checkout cukup 2 langkah.', 3),
  (7, 1, '[]', '[]', 'Serah terima akses hosting dan dokumentasi.', 4),
  (8, 1, '[]', '[]', 'Proyek ditunda sampai budget Q1 klien disetujui.', 2),
  (9, 1, '[]', '[]', '', 2);

-- Item MoM (id 1..9). Item 3 menggantikan item 1.
INSERT INTO mom_items (mom_id, mom_version_id, project_id, type, title, reason, status, source, supersedes_id, verified_by, verified_at) VALUES
  (1, 1, 1, 'decision', 'Warna aksen memakai biru #2F5BD3', NULL, 'verified', 'ai', NULL, 2, now() - interval '30 days'),
  (1, 1, 1, 'decision', 'Grafik portofolio punya alternatif tabel', 'Tim kepatuhan klien meminta data terbaca tanpa bergantung warna.', 'verified', 'ai', NULL, 2, now() - interval '30 days'),
  (2, 2, 1, 'decision', 'Warna aksen diganti dari biru ke hijau tua', 'Biru terlalu mirip dengan kompetitor utama klien.', 'verified', 'ai', 1, 2, now() - interval '23 days'),
  (3, 3, 1, 'decision', 'Onboarding dipersingkat dari 5 menjadi 3 langkah', 'Klien menemukan 40% calon nasabah berhenti di verifikasi dokumen.', 'verified', 'ai', NULL, 2, now() - interval '16 days'),
  (4, 4, 1, 'decision', 'Ikon memakai gaya outline 1.5px', 'Lebih konsisten dengan tipografi Inter.', 'suggested', 'ai', NULL, NULL, NULL),
  (4, 4, 1, 'decision', 'Font utama diganti ke Inter', NULL, 'suggested', 'ai', NULL, NULL, NULL),
  (5, 5, 2, 'decision', 'Arah brand hangat dan editorial', NULL, 'verified', 'ai', NULL, 2, now() - interval '1 day'),
  (6, 6, 3, 'decision', 'Checkout cukup 2 langkah', NULL, 'suggested', 'ai', NULL, NULL, NULL),
  (8, 8, 5, 'decision', 'Proyek ditunda sampai budget Q1 disetujui', NULL, 'verified', 'manual', NULL, 2, now() - interval '32 days');

-- Action item dari Scope of Work (langsung verified karena ditulis PM)
INSERT INTO mom_items (mom_id, mom_version_id, project_id, type, title, assignee_id, due_date, status, source, verified_by, verified_at, is_done) VALUES
  (3, 3, 1, 'action', 'Ekspor aset ikon outline ke Figma library', 3, (now() + interval '1 day')::date, 'verified', 'sow', 2, now() - interval '16 days', true),
  (3, 3, 1, 'action', 'Rapikan komponen tabel portofolio (mode tabel)', 3, (now() + interval '4 days')::date, 'verified', 'sow', 2, now() - interval '16 days', false),
  (3, 3, 1, 'action', 'Siapkan copy untuk langkah verifikasi dokumen', 4, (now() + interval '5 days')::date, 'verified', 'sow', 2, now() - interval '16 days', false);

INSERT INTO document_links (project_id, label, url, kind, added_by) VALUES
  (1, 'Desain UI', 'https://www.figma.com/file/demo-nexa', 'figma', 2),
  (1, 'Brief proyek', 'https://www.notion.so/demo-nexa-brief', 'notion', 2),
  (2, 'Moodboard', 'https://www.figma.com/file/demo-arunika', 'figma', 2),
  (3, 'Prototype', 'https://www.figma.com/file/demo-kopi', 'figma', 3);

-- Kembalikan pengaturan Admin (tanpa updated_by, karena user lama sudah direset).
INSERT INTO app_settings (key, value) SELECT key, value FROM keep_settings
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

COMMIT;
