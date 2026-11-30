-- Satu proyek demo sesuai alur MoM terbaru: transkrip Fathom -> template MoM (Judul, Scope of Work,
-- Fathom, File tambahan) -> keputusan terverifikasi di Decision History.
-- SEMUA DATA FIKTIF. Tidak menghapus apa pun: user dicari lewat email, aman dijalankan ulang
-- (proyek demo lama dengan nama yang sama dihapus dulu).
-- Jalankan: make seed-demo
--   atau:   docker compose exec -T db psql -U projecthub -d projecthub -v ON_ERROR_STOP=1 < seed/demo-project.sql

BEGIN;

-- Hapus versi lama proyek demo ini saja
CREATE TEMP TABLE old_demo ON COMMIT DROP AS SELECT id FROM projects WHERE name = 'Kartu Pintar Collect';
UPDATE mom_items SET supersedes_id = NULL WHERE project_id IN (SELECT id FROM old_demo);
DELETE FROM comments WHERE project_id IN (SELECT id FROM old_demo);
DELETE FROM ai_runs WHERE mom_version_id IN (
  SELECT v.id FROM mom_versions v JOIN moms m ON m.id = v.mom_id WHERE m.project_id IN (SELECT id FROM old_demo));
DELETE FROM mom_items WHERE project_id IN (SELECT id FROM old_demo);
DELETE FROM document_links WHERE project_id IN (SELECT id FROM old_demo);
DELETE FROM mom_attachments WHERE project_id IN (SELECT id FROM old_demo);
DELETE FROM mom_versions WHERE mom_id IN (SELECT id FROM moms WHERE project_id IN (SELECT id FROM old_demo));
DELETE FROM moms WHERE project_id IN (SELECT id FROM old_demo);
DELETE FROM project_services WHERE project_id IN (SELECT id FROM old_demo);
DELETE FROM project_members WHERE project_id IN (SELECT id FROM old_demo);
DELETE FROM projects WHERE id IN (SELECT id FROM old_demo);

CREATE TEMP TABLE u ON COMMIT DROP AS
  SELECT (SELECT id FROM users WHERE email = 'yovi@dipainhouse.com')  AS yovi,
         (SELECT id FROM users WHERE email = 'azka@dipainhouse.com')  AS azka,
         (SELECT id FROM users WHERE email = 'jihan@dipainhouse.com') AS jihan,
         (SELECT id FROM users WHERE email = 'bima@dipainhouse.com')  AS bima;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM u WHERE yovi IS NULL OR azka IS NULL OR jihan IS NULL OR bima IS NULL) THEN
    RAISE EXCEPTION 'Akun yovi/azka/jihan/bima belum ada. Jalankan make seed dulu.';
  END IF;
END $$;

INSERT INTO clients (name) VALUES ('Kartu Pintar Indonesia') ON CONFLICT (name) DO NOTHING;

INSERT INTO projects (client_id, name, description, status, visibility, created_by, created_at, updated_at)
SELECT (SELECT id FROM clients WHERE name = 'Kartu Pintar Indonesia'), 'Kartu Pintar Collect',
       'Aplikasi mobile untuk kolektor dan toko kartu koleksi: cek harga pasar per kondisi kartu (PSA), riwayat harga, dan koleksi pribadi.',
       'aktif', 'client', yovi, now() - interval '21 days', now() - interval '1 day'
FROM u;

CREATE TEMP TABLE p ON COMMIT DROP AS SELECT id FROM projects WHERE name = 'Kartu Pintar Collect';

INSERT INTO project_members (project_id, user_id, role)
SELECT p.id, x.uid, x.role FROM p, u,
  LATERAL (VALUES (u.yovi, 'pm'), (u.azka, 'staf'), (u.jihan, 'staf'), (u.bima, 'staf')) AS x(uid, role);

INSERT INTO project_services (project_id, service_id)
SELECT p.id, s.id FROM p, services s WHERE s.name IN ('UI/UX Design', 'Front End Dev');

-- MoM 1..3, semua sudah terbit. Peserta tamu disimpan sebagai {"name": "..."}.
CREATE TEMP TABLE mom_src (n int, title text, d date, fathom text, sow jsonb, note text, transcript text, guests jsonb) ON COMMIT DROP;
INSERT INTO mom_src VALUES
(1, 'Kick-off Desain Card Intelligence', (now() - interval '20 days')::date,
 'https://fathom.video/share/demo-kick-off-card-intelligence',
 '[{"who":"bima","task":"Wireframe halaman Card Intelligence (overview, riwayat harga, listing)","due":7},
   {"who":"azka","task":"Riset API harga pasar kartu dan batas request-nya","due":5},
   {"who":"guest:Rakha","task":"Moodboard visual dan arah warna","due":4}]',
 '- Target pengguna utama: pemilik toko kartu yang butuh harga cepat saat transaksi.
- Referensi tampilan harga: Steam Community Market.',
 'Kick-off Card Intelligence - November 10
VIEW RECORDING - 24 mins: https://fathom.video/share/demo-kick-off-card-intelligence

---

0:05 - Yovi
  Oke teman-teman, hari ini kick-off desain Card Intelligence. Target utamanya pemilik toko kartu yang butuh harga cepat waktu transaksi.

3:40 - Rakha Labib
  Untuk warna, saya usul tema gelap ya Mas, karena dipakai lama di toko dan data harganya lebih kebaca.

4:10 - Yovi
  Setuju, kita pakai tema gelap sebagai default, alasannya dipakai lama di toko dan kontras data harga lebih jelas.

9:30 - Azka
  Untuk data harga saya cek dulu API-nya, takutnya ada batas request.

12:00 - Yovi
  Sumber harga kita ambil dari satu penyedia dulu supaya cepat, nanti kalau perlu baru tambah.',
 '["Rakha Labib"]'),
(2, 'Feedback Klien Card Intelligence', (now() - interval '10 days')::date,
 'https://fathom.video/share/demo-feedback-klien-card-intelligence',
 '[{"who":"bima","task":"Ubah layout Card Intelligence jadi tanpa scroll di satu layar HP","due":2},
   {"who":"bima","task":"Tambah riwayat harga per kondisi kartu (PSA 10 sampai PSA 1)","due":3},
   {"who":"azka","task":"Siapkan komponen grafik riwayat harga yang ringkas","due":4},
   {"who":"yovi","task":"Konfirmasi lembur tim desain ke HR","due":1}]',
 '- Klien suka arah desain, tapi Card Intelligence terlalu panjang.
- Axe Reveal (pencarian umum) tetap boleh scroll.',
 'Feedback Klien Card Intelligence - November 20
VIEW RECORDING - 13 mins: https://fathom.video/share/demo-feedback-klien-card-intelligence

---

0:13 - Yovi
  Klien sudah lihat Figma dan suka arah desainnya. Tapi untuk Card Intelligence mereka mau semua data penting kelihatan di satu layar HP, tanpa scroll, karena dipakai cepat waktu transaksi di toko.

5:20 - Yovi
  Harga juga harus lebih detail, per kondisi kartu, PSA 10 sampai yang paling bawah, contohnya kayak Steam Market.

8:14 - Bima Santoso
  Berarti aturan tanpa scroll ini berlaku di semua tab Card Intelligence ya Mas?

8:30 - Yovi
  Iya, khusus Card Intelligence. Axe Reveal itu pencarian umum, jadi boleh scroll.

10:40 - Yovi
  Deadline besok, jadi kemungkinan ada lembur, nanti saya konfirmasi ke HR.',
 '[]'),
(3, 'Review Desain Card Intelligence v2', (now() - interval '2 days')::date,
 'https://fathom.video/share/demo-review-desain-v2',
 '[{"who":"bima","task":"Terapkan tema terang sebagai default dan rapikan kontras","due":3},
   {"who":"azka","task":"Integrasi data harga dari dua sumber dan tampilkan rata-ratanya","due":6},
   {"who":"jihan","task":"Uji tampilan tanpa scroll di 5 ukuran HP paling umum","due":5}]',
 '- Klien menilai tema gelap terlalu redup di bawah lampu toko.',
 'Review Desain v2 - November 28
VIEW RECORDING - 18 mins: https://fathom.video/share/demo-review-desain-v2

---

0:20 - Yovi
  Hasil review klien: layout tanpa scroll sudah oke. Tapi tema gelap ternyata terlalu redup di bawah lampu toko, jadi klien minta tema terang sebagai default.

6:10 - Azka
  Untuk harga, satu sumber kadang telat update. Saran saya ambil dari dua sumber lalu pakai rata-rata.

6:45 - Yovi
  Oke, kita pakai dua sumber dan rata-ratanya, supaya harga tidak bergantung pada satu penyedia.

11:00 - Jihan
  Saya tes di beberapa ukuran HP ya, biar aman tanpa scroll.',
 '[]');

-- PIC "guest:Nama" = PIC tanpa akun
CREATE TEMP TABLE sow_rows ON COMMIT DROP AS
SELECT s.n, e.ord, e.j->>'task' AS task, (s.d + ((e.j->>'due')::int))::date AS due,
       CASE e.j->>'who' WHEN 'yovi' THEN u.yovi WHEN 'azka' THEN u.azka WHEN 'jihan' THEN u.jihan WHEN 'bima' THEN u.bima END AS assignee,
       CASE WHEN e.j->>'who' LIKE 'guest:%' THEN substr(e.j->>'who', 7) END AS guest
FROM mom_src s CROSS JOIN u, jsonb_array_elements(s.sow) WITH ORDINALITY AS e(j, ord);

INSERT INTO moms (project_id, title, meeting_date, status, fathom_url, current_version, created_by, published_by, published_at, created_at, updated_at)
SELECT p.id, s.title, s.d, 'published', s.fathom, 1, u.yovi, u.yovi, s.d + time '16:00', s.d + time '14:00', s.d + time '16:00'
FROM mom_src s, p, u ORDER BY s.n;

CREATE TEMP TABLE m ON COMMIT DROP AS
SELECT s.n, mo.id AS mom_id, s.d FROM mom_src s JOIN moms mo ON mo.title = s.title AND mo.project_id = (SELECT id FROM p);

-- Catatan: dokumen Tiptap berisi bullet list dari tiap baris "- ..."
INSERT INTO mom_versions (mom_id, version, participants, scope_of_work, note, note_doc, transcript, created_by, created_at)
SELECT m.mom_id, 1,
  (SELECT jsonb_agg(jsonb_build_object('userId', x)) FROM unnest(ARRAY[u.yovi, u.azka, u.jihan, u.bima]) x)
    || COALESCE((SELECT jsonb_agg(jsonb_build_object('name', g)) FROM jsonb_array_elements_text(s.guests) g), '[]'::jsonb),
  (SELECT jsonb_agg(CASE WHEN r.assignee IS NOT NULL
                      THEN jsonb_build_object('assigneeId', r.assignee, 'task', r.task, 'dueDate', r.due::text)
                      ELSE jsonb_build_object('assigneeName', r.guest, 'task', r.task, 'dueDate', r.due::text) END
                    ORDER BY r.ord) FROM sow_rows r WHERE r.n = s.n),
  regexp_replace(s.note, '^- ', '', 'gn'),
  jsonb_build_object('type', 'doc', 'content', jsonb_build_array(jsonb_build_object('type', 'bulletList', 'content',
    (SELECT jsonb_agg(jsonb_build_object('type', 'listItem', 'content', jsonb_build_array(
              jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(
                jsonb_build_object('type', 'text', 'text', regexp_replace(l, '^- ', '')))))) ORDER BY o)
     FROM unnest(string_to_array(s.note, E'\n')) WITH ORDINALITY AS t(l, o) WHERE btrim(l) <> '')))),
  s.transcript, u.yovi, m.d + time '16:00'
FROM m JOIN mom_src s ON s.n = m.n, u;

-- Action item dari Scope of Work (verified saat terbit). MoM lama sebagian sudah selesai.
INSERT INTO mom_items (mom_id, mom_version_id, project_id, type, title, assignee_id, assignee_name, due_date,
                       status, source, verified_by, verified_at, is_done, done_by, done_at)
SELECT m.mom_id, v.id, p.id, 'action', r.task, r.assignee, r.guest, r.due, 'verified', 'sow', u.yovi, m.d + time '16:00',
       m.n < 3, CASE WHEN m.n < 3 THEN COALESCE(r.assignee, u.yovi) END, CASE WHEN m.n < 3 THEN r.due + time '15:00' END
FROM sow_rows r JOIN m ON m.n = r.n JOIN mom_versions v ON v.mom_id = m.mom_id AND v.version = 1, p, u;

-- Keputusan terverifikasi (Decision History), termasuk yang menggantikan keputusan lama
CREATE TEMP TABLE dec_src (k text, n int, title text, reason text, supersedes text) ON COMMIT DROP;
INSERT INTO dec_src VALUES
 ('dark',     1, 'Tema gelap sebagai tampilan default', 'Aplikasi dipakai lama di toko; kontras data harga lebih jelas di tema gelap.', NULL),
 ('onesrc',   1, 'Data harga diambil dari satu penyedia dulu', 'Supaya MVP cepat jadi; sumber lain ditambah kalau perlu.', NULL),
 ('steam',    1, 'Tampilan harga mengacu ke Steam Community Market', 'Pola yang sudah dikenal kolektor: harga per kondisi dan riwayat.', NULL),
 ('noscroll', 2, 'Card Intelligence tanpa scroll dalam satu layar HP', 'Pemilik toko butuh semua data harga sekaligus saat transaksi.', NULL),
 ('psa',      2, 'Riwayat harga ditampilkan per kondisi kartu (PSA 10 sampai PSA 1)', 'Harga sangat bergantung pada kondisi kartu; klien minta data lengkap.', NULL),
 ('axe',      2, 'Axe Reveal tetap boleh scroll', 'Axe Reveal adalah pencarian umum, bukan alat cek harga cepat.', NULL),
 ('light',    3, 'Tema terang sebagai tampilan default', 'Tema gelap terlalu redup di bawah lampu toko menurut pengujian klien.', 'dark'),
 ('twosrc',   3, 'Harga memakai rata-rata dari dua penyedia data', 'Satu sumber kadang telat update; harga tidak bergantung pada satu penyedia.', 'onesrc');

CREATE TEMP TABLE dec_ids (k text, id bigint) ON COMMIT DROP;
WITH ins AS (
  INSERT INTO mom_items (mom_id, mom_version_id, project_id, type, title, reason, status, source, verified_by, verified_at)
  SELECT m.mom_id, v.id, p.id, 'decision', d.title, d.reason, 'verified', 'ai', u.yovi,
         m.d + time '16:00' + (row_number() OVER (ORDER BY d.n, d.k)) * interval '1 minute'
  FROM dec_src d JOIN m ON m.n = d.n JOIN mom_versions v ON v.mom_id = m.mom_id AND v.version = 1, p, u
  RETURNING id, title
)
INSERT INTO dec_ids SELECT d.k, ins.id FROM ins JOIN dec_src d ON d.title = ins.title;

UPDATE mom_items i SET supersedes_id = old.id
FROM dec_src d JOIN dec_ids new ON new.k = d.k JOIN dec_ids old ON old.k = d.supersedes
WHERE i.id = new.id;

-- File tambahan: link per MoM (bagian 4 template) + link proyek
INSERT INTO document_links (project_id, mom_id, label, url, kind, added_by)
SELECT p.id, m.mom_id, l.label, l.url, l.kind, u.yovi
FROM (VALUES
  (1, 'Brief proyek', 'https://www.notion.so/demo-kartu-pintar-brief', 'notion'),
  (1, 'Moodboard', 'https://www.figma.com/file/demo-kartu-pintar-moodboard', 'figma'),
  (2, 'Catatan feedback klien', 'https://www.notion.so/demo-kartu-pintar-feedback', 'notion'),
  (2, 'Desain Card Intelligence', 'https://www.figma.com/file/demo-kartu-pintar-ci', 'figma'),
  (3, 'Desain Card Intelligence v2', 'https://www.figma.com/file/demo-kartu-pintar-ci-v2', 'figma'),
  (3, 'Daftar ukuran HP uji', 'https://drive.google.com/file/d/demo-kartu-pintar-devices', 'drive')
) AS l(n, label, url, kind) JOIN m ON m.n = l.n, p, u;

INSERT INTO document_links (project_id, label, url, kind, added_by)
SELECT p.id, 'Desain UI utama', 'https://www.figma.com/file/demo-kartu-pintar', 'figma', u.yovi FROM p, u;

COMMIT;
