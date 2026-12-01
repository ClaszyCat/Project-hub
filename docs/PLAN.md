# Project Hub — Plan MVP

**Deadline demo:** 7 Desember 2026 · **Tim:** PM (desain, data, prompt) + Dev A (backend) + Dev B (frontend)

## 1. Alur inti

1. **PM/Admin menulis MoM di Hub** dengan format Dipa: judul, tanggal, peserta, *Scope of Work* per orang (task + PIC + tenggat), *Note*, link Fathom, transkrip (opsional, paste manual), dan link file.
2. **Klik "Analisis dengan AI".** AI mengekstrak **keputusan** dan **file/referensi** dari Note dan transkrip, lalu memberi **peringatan**:
   - keputusan yang bertentangan dengan keputusan lama,
   - keputusan tanpa alasan,
   - task tanpa tenggat,
   - hal yang dibahas di transkrip tapi tidak ada di MoM.
3. **PM review per item:** Setujui / Edit / Tolak.
4. **Terbitkan.** Item yang disetujui jadi *verified* ("Diverifikasi oleh Rina P.") dan muncul di Overview dan Decision History, lengkap dengan link ke MoM sumbernya.

Prinsip: **AI tidak pernah memverifikasi sendiri.** Status terverifikasi selalu datang dari PM.

Baris Scope of Work langsung jadi action item (`source = 'sow'`) tanpa lewat AI, karena PM sudah mengisinya terstruktur.

Status MoM: `draft` → `review` (sudah dianalisis) → `published`. Mengedit MoM yang sudah terbit akan membuat **versi baru** (`mom_versions`).

## 2. Hak akses

| Role | Baca | Buat/edit MoM | Verifikasi | Kelola anggota | Kontribusi* |
|---|---|---|---|---|---|
| Admin | Semua | ✓ | ✓ | ✓ | ✓ |
| PM proyek | Proyeknya + internal | ✓ | ✓ | ✓ | ✓ |
| Staf (anggota) | Proyeknya + internal | ✗ | ✗ | ✗ | ✓ |
| Karyawan lain | Proyek internal | ✗ | ✗ | ✗ | ✗ |

\*Kontribusi = komentar, tambah link file, centang action item.

- Role **global** (`users.role`: admin/pm/staf) menentukan siapa yang boleh membuat proyek.
- Role **proyek** (`project_members.role`: pm/staf) menentukan hak di proyek itu.
- Implementasinya di `api/internal/handler/access.go`.

## 3. Halaman

| Halaman | Rute | Prioritas |
|---|---|---|
| Login | `/login` | MVP ✓ |
| Daftar proyek | `/proyek` | MVP ✓ |
| Overview | `/proyek/:id` | MVP ✓ |
| Meeting Notes | `/proyek/:id/mom` | MVP |
| Editor MoM + panel AI | `/proyek/:id/mom/baru`, `/proyek/:id/mom/:momId` | MVP (inti demo) |
| Decision History | `/proyek/:id/keputusan` | MVP |
| Knowledge Search | `/proyek/:id/cari` | MVP (keyword) |
| Handover | `/proyek/:id/handover` | Fase 2 ("Segera hadir") |

## 4. API (`/api/v1`)

| Endpoint | Fungsi | Akses | Status |
|---|---|---|---|
| `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Sesi | Semua | ✓ |
| `GET /projects?status=&visibility=&q=` | Daftar proyek | Sesuai visibilitas | ✓ |
| `GET /projects/:id` | Detail + overview | Pembaca | ✓ |
| `POST /projects`, `PATCH /projects/:id` | Buat/edit proyek | Admin/PM | |
| `GET/POST/DELETE /projects/:id/members` | Anggota | PM proyek/Admin | |
| `GET /projects/:id/moms` | Daftar MoM (staf: published saja) | Pembaca | |
| `POST /projects/:id/moms`, `GET/PUT /moms/:id` | Buat/simpan MoM (versi baru jika sudah terbit) | PM/Admin | |
| `POST /moms/:id/analyze` | Jalankan AI → `ai_runs` + `mom_items` (suggested) | PM/Admin | |
| `PATCH /mom-items/:id` | Setujui/tolak/edit item | PM/Admin | |
| `POST /moms/:id/publish` | Item disetujui → verified, MoM → published | PM/Admin | |
| `PATCH /mom-items/:id/done` | Centang action item | Assignee/PM | |
| `GET /projects/:id/decisions` | Timeline keputusan | Pembaca | |
| `POST /projects/:id/links`, `DELETE /links/:id` | Link file | Anggota | |
| `GET /projects/:id/search?q=` | Full-text search | Pembaca | |

Semua error dikembalikan dalam bentuk `{"error": "pesan"}`.

## 5. Desain AI (`api/internal/ai/` — belum dibuat)

- **Input:** Note, transkrip, Scope of Work, dan 30 keputusan terverifikasi terakhir di proyek itu (untuk deteksi konflik; tidak perlu embedding).
- **Output:** JSON dengan schema ketat:
  ```json
  {
    "decisions":  [{ "title": "", "reason": "", "conflictsWithId": null }],
    "references": [{ "label": "", "url": "" }],
    "warnings":   [{ "type": "conflict|no_reason|no_due_date|missing_from_mom", "message": "", "ref": "" }]
  }
  ```
- **Validasi di Go.** Kalau JSON tidak valid, coba ulang sekali. Kalau masih gagal, tampilkan error, dan PM tetap bisa menambah item manual. Demo tidak boleh macet karena AI.
- Dipanggil **sinkron** dengan timeout 30 detik, tanpa job queue.
- Simpan `model` dan `prompt_version` di `ai_runs`.
- Uji prompt dengan ±10 MoM asli Dipa yang sudah dianonimkan (Indo-Inggris campur, nama panggilan).

## 6. Jadwal

| Tanggal | Dev A (Go) | Dev B (React) | PM |
|---|---|---|---|
| 28–29 Nov | ✓ Kerangka repo, docker, migrasi, auth, projects | ✓ Layout, login, daftar proyek, overview | Sepakati kontrak API. Kumpulkan 10 MoM untuk uji prompt |
| 30 Nov | Members, buat/edit proyek | Form buat proyek, kelola anggota | Finalisasi desain Editor MoM |
| 1 Des | CRUD MoM + versi + links | Meeting Notes, mulai Editor MoM | Prompt v1, uji manual |
| 2 Des | `/analyze` + validasi JSON | Form Editor MoM | Uji prompt ke 10 MoM |
| 3 Des | Verify/publish, decisions, supersedes | Panel AI, Terbitkan, Decision History | Seed data demo final |
| 4 Des | Search · **FEATURE FREEZE** | Search, tampilan per role | Skenario demo |
| 5 Des | Deploy, bug bash | Bug bash, polish | Tes semua skenario (PM & Staf) |
| 6 Des | Standby | Standby | Latihan pitch + video demo cadangan |
| 7 Des | **Demo** | | |

**Dipotong dari MVP:** Handover AI, komentar (kalau sempat), Google SSO, API Fathom.

## 7. Risiko

- **Dev belum fasih Go/Fiber.** Dengan 9 hari tidak ada waktu belajar framework baru.
- **Kontrak FE/BE tidak sinkron.** `web/src/api/types.ts` ↔ struct Go wajib diubah dalam PR yang sama.
- **Kualitas AI pada MoM Dipa.** Uji dengan MoM asli sejak 1 Des.

## 8. Akun dibuat Admin (dibangun 1 Des 2026)

> **Diperbarui 1 Des 2026:** dibangun sebelum demo dengan **password sementara**, bukan link undangan.
> Admin: Dashboard Admin → User & Role → **Tambah user** (nama, email, role) → password sementara tampil sekali
> untuk disalin. User wajib ganti password saat login pertama. **Kelola**: ubah nama/email/role, reset password
> (password sementara baru, semua sesi putus), nonaktifkan/aktifkan. Sesi dicek ke database tiap request
> (status aktif, role terbaru, versi sesi). Rencana link undangan di bawah belum dibangun.

### Rencana awal (28 Nov): akun invite-only

Diputuskan 28 Nov 2026: dikerjakan **setelah demo 7 Des**. Untuk demo cukup akun dari `seed/seed.sql`.

**Aturan**
- Tidak ada registrasi publik. Akun hanya lewat undangan.
- **Hanya Admin** yang bisa mengundang. Domain email **bebas** (Admin yang menentukan siapa diundang).
- Undangan = link sekali pakai, berlaku 7 hari, bisa dibatalkan/dibuat ulang. Admin menyalin link dan mengirimnya sendiri (Telegram/WA), jadi tidak perlu server email.
- Token disimpan sebagai hash. Email yang sudah terdaftar ditolak.
- Role global (admin/pm/staf) ditentukan Admin saat mengundang dan bisa diubah Admin. Role per proyek tetap diatur PM lewat Kelola anggota.
- Karyawan keluar: **dinonaktifkan, bukan dihapus** (nama tetap tampil di MoM/keputusan lama). Admin tidak bisa menonaktifkan diri sendiri atau Admin terakhir.
- Middleware auth mengecek user masih aktif di setiap request (sesi JWT 7 hari tidak boleh tetap jalan setelah dinonaktifkan).
- Lupa password: Admin membuat link reset (mekanisme sama dengan undangan). Semua user bisa ganti password sendiri.

**Yang dibangun**
- DB: tabel `invites` (email, nama, role, token_hash, jenis invite/reset, expires_at, created_by, used_at), kolom `users.disabled_at`.
- API Admin: daftar user, ubah role, nonaktifkan/aktifkan, buat/daftar/batalkan undangan & link reset.
- API publik: `GET /invites/:token` (cek), `POST /invites/:token/accept` (set password → login).
- API user: ganti password sendiri.
- Web: Pengaturan → tab User (tabel user + undangan tertunda, "Undang", "Salin link"); halaman `/undangan/:token`; menu ganti password.

Perkiraan: ±1 hari kerja.
