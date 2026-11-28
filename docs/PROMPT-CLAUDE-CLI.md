# Prompt konteks untuk Claude CLI — Project Hub

Salin semua isi di bawah garis ini ke Claude CLI (jalankan dari folder `E:\Coding\Project-hub`).

---

Kamu membantu aku (Yovii, PM di Dipa) membangun **Project Hub**. Ini proyek untuk kompetisi inovasi internal Dipa dengan **demo tanggal 7 Desember 2026**. Tim: aku (PM, desain, data demo, prompt AI) + 2 developer. Pakai bahasa Indonesia yang santai. Bersikaplah kritis: kalau scope terlalu besar atau ada ide yang berisiko untuk deadline, bilang terus terang.

## Apa itu Project Hub

Satu tempat untuk semua MoM (Minutes of Meeting) per proyek, lengkap dengan version control. Di Dipa, MoM ditulis PM setelah meeting alignment internal antara PM dan tim (bukan meeting dengan klien). Formatnya: judul, **Scope of Work** per orang (task, PIC, tenggat), **Note**, dan link rekaman **Fathom**. Selama ini MoM dikirim manual di grup Telegram, sehingga keputusan dan alasannya mudah hilang.

Alur inti:
1. **PM/Admin menulis MoM langsung di Hub** (input manual; ide bot Telegram sudah ditolak, jangan diusulkan lagi). Isinya: judul, tanggal, peserta, Scope of Work, Note, link Fathom, transkrip Fathom yang di-paste manual (opsional), dan link file pendukung (Figma/Notion/Drive).
2. **Klik "Analisis dengan AI".** AI mengekstrak **keputusan** dan **file/referensi** dari Note dan transkrip, lalu memberi **peringatan**: keputusan yang bertentangan dengan keputusan lama, keputusan tanpa alasan, task tanpa tenggat, dan hal yang dibahas di transkrip tapi tidak tertulis di MoM.
3. **PM me-review tiap item:** Setujui / Edit / Tolak.
4. **Terbitkan.** Item yang disetujui jadi "Diverifikasi oleh <PM>" dan masuk ke Overview dan Decision History, lengkap dengan link ke MoM sumbernya.

Prinsip penting:
- **AI tidak pernah memverifikasi sendiri.** Status terverifikasi selalu berasal dari PM.
- **Baris Scope of Work langsung jadi action item** (`source='sow'`) tanpa lewat AI.
- **Status MoM:** `draft` → `review` (sudah dianalisis) → `published`. Mengedit MoM yang sudah terbit membuat versi baru (`mom_versions`).
- **Keputusan lama bisa digantikan** keputusan baru lewat `supersedes_id`; di Decision History, keputusan lama tampil dicoret.

## Hak akses

- **Admin:** semua akses.
- **PM proyek:** membuat, mengedit, dan memverifikasi MoM; mengelola anggota proyek.
- **Staf (anggota proyek):** berkomentar, menambah link file, dan mencentang action item; tidak bisa membuat MoM.
- **Karyawan lain:** hanya bisa membaca proyek `internal`. Proyek `restricted` hanya terlihat oleh anggotanya.
- **Dua jenis role:**
  - Role global (`users.role`: admin/pm/staf) menentukan siapa yang boleh membuat proyek.
  - Role proyek (`project_members.role`: pm/staf) menentukan hak di proyek itu.
- Semua aturan akses ada di `api/internal/handler/access.go`.

## Keputusan UI (dari mockup, lihat `docs/mockup.html`)

- **Daftar proyek:**
  - Filter Status (chip) dipisah dari filter Visibilitas (dropdown).
  - Ada kolom "Perlu review", hanya untuk PM/Admin.
  - PIC ditampilkan di bawah nama proyek.
  - Kolom "Aktivitas terakhir" menyebut MoM terakhir.
  - Urutan: proyek aktif dulu, lalu berdasarkan aktivitas terbaru.
- **Overview proyek:**
  - Teks hak akses di banner harus konsisten dengan kartu Anggota.
  - Tombol utama "Buat MoM" di header, hanya untuk PM/Admin.
  - Ada alert "X item menunggu verifikasi".
- **Tab Handover** diberi badge "Segera" (Fase 2).
- **Tab proyek:** Overview, Meeting Notes, Decision History, Knowledge Search, Handover.

## Stack & repo

- **Frontend:** React + TypeScript (Vite), React Router, TanStack Query, Tailwind v4. Token warna mengikuti mockup dan didefinisikan di `web/src/index.css`.
- **Backend:** Go 1.23 + Fiber v2, pgx v5 (query SQL langsung; sqlc belum dipakai), migrasi goose yang di-embed dan otomatis jalan saat start, JWT di cookie httpOnly.
- **DB:** PostgreSQL 16. Search pakai full-text search (`tsvector` config `simple` + index GIN).
- **Docker lokal (`docker compose up`):**
  - db: port host **5433**
  - api: Go dengan hot reload (air) di port 8080
  - web: Vite di port 5173, request `/api` diteruskan ke api
  - adminer: port 8081, profile `tools`
- **Production:** `Dockerfile` multi-stage dan `docker-compose.prod.yml`. Fiber sekaligus menyajikan build React.
- **Repo:** GitHub private https://github.com/ClaszyCat/Project-hub, monorepo (`api/` + `web/`). `main` diproteksi; kerja di branch `feat/...`, masuk lewat PR, squash merge. CI (GitHub Actions) menjalankan `go vet/build/test` dan `npm run build`.
- **Data demo:** `seed/seed.sql`, semua fiktif. Akun: rina@dipainhouse.com (PM), bima@dipainhouse.com (staf, tapi PM di Kopi Senja), dewi@dipainhouse.com (staf), admin@dipainhouse.com, plus akun tim yovi@dipainhouse.com (PM), azka@dipainhouse.com dan jihan@dipainhouse.com (staf, Dev/QA). Password semua akun: `password123`.
- **Dokumen:** plan lengkap di `docs/PLAN.md` (endpoint API, skema, desain AI, jadwal). Baca file ini dan `README.md` dulu.

## Status saat ini

Kerangka sudah dibuat tapi **belum pernah dijalankan atau di-compile** (dibuat di lingkungan tanpa Go dan tanpa akses internet). Langkah pertama: jalankan `docker compose up --build` dan perbaiki error yang muncul, baik error compile Go, migrasi SQL, seed, maupun build Vite. File `api/go.sum` terbentuk saat run pertama dan wajib di-commit.

**Sudah ada:**
- Auth: login, logout, `GET /auth/me`.
- `GET /projects` (filter, jumlah perlu review, aturan visibilitas).
- `GET /projects/:id` (detail, anggota, link, 3 keputusan terakhir, `canManage`/`canContribute`).
- Skema DB lengkap: users, clients, projects, services, project_services, project_members, moms, mom_versions, mom_items, ai_runs, document_links, comments.
- UI: layout sidebar/topbar, dark mode, Login, Daftar proyek, header proyek dengan tab, Overview. Tab lain masih placeholder.

**Kontrak API:** tipe di `web/src/api/types.ts` harus sama dengan tag JSON struct Go di `api/internal/handler/`. Kalau salah satunya diubah, yang lain ikut diubah di PR yang sama.

## Langkah berikutnya (urutan sesuai jadwal)

1. Pastikan `docker compose up` dan `make seed` jalan; perbaiki error.
2. Kelola anggota (`/projects/:id/members`), buat dan edit proyek.
3. CRUD MoM + versi, halaman Meeting Notes (staf hanya melihat MoM yang sudah published).
4. `POST /moms/:id/analyze`:
   - Panggil LLM secara sinkron dengan timeout 30 detik dan output JSON schema ketat (`decisions[]`, `references[]`, `warnings[]`).
   - Kirim 30 keputusan terverifikasi terakhir sebagai konteks untuk deteksi konflik.
   - Kalau JSON tidak valid, coba ulang sekali; kalau masih gagal, tampilkan error dan PM tetap bisa menambah item manual.
   - Simpan hasilnya ke `ai_runs` beserta `model` dan `prompt_version`.
5. Editor MoM + panel review AI (form di kiri, hasil AI di kanan), lalu `PATCH /mom-items/:id` dan `POST /moms/:id/publish`.
6. Decision History (dengan supersedes), full-text search, centang action item, tambah link.

**Jadwal:** feature freeze **4 Des**; 5 Des testing dan polish; 6 Des latihan pitch dan rekam video demo cadangan; **7 Des demo**.

**Dipotong dari MVP:** Handover AI (cukup "Segera hadir"), komentar (dikerjakan kalau sempat), Google SSO, API Fathom (cukup link + transkrip manual), bot Telegram.

**Risiko yang perlu dijaga:**
- Dev mungkin belum fasih Go/Fiber.
- Kontrak FE/BE bisa tidak sinkron.
- Kualitas AI pada MoM Dipa yang campur Indonesia-Inggris dan penuh nama panggilan. Uji dengan ±10 MoM asli yang sudah dianonimkan.

Mulai dengan membaca `README.md` dan `docs/PLAN.md`, lalu jalankan langkah 1.
