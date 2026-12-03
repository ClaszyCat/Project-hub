# Project Hub

Satu tempat untuk semua MoM per proyek. PM menulis MoM, AI menarik keputusan dan memberi peringatan, lalu PM memverifikasi. Keputusan yang sudah diverifikasi masuk ke Decision History dan bisa dicari tim.

**Stack:** React (Vite, TypeScript, React Router, TanStack Query, Tailwind v4) · Go + Fiber · PostgreSQL 16 · Docker

Rencana lengkap ada di [`docs/PLAN.md`](docs/PLAN.md). Mockup yang bisa diklik ada di [`docs/mockup.html`](docs/mockup.html) (buka langsung di browser).

---

## Menjalankan di lokal

Prasyarat: **Docker Desktop** dan **Git**. Go dan Node tidak wajib diinstal di laptop karena semuanya jalan di container.

```bash
cp .env.example .env        # Windows PowerShell: copy .env.example .env
docker compose up --build   # atau: make up
```

Run pertama agak lama karena harus download image dan dependency. Setelah log API menampilkan `Project Hub API jalan di :8080`, buka terminal baru lalu isi data demo:

```bash
make seed
# tanpa make (PowerShell):
Get-Content seed/seed.sql | docker compose exec -T db psql -U projecthub -d projecthub -v ON_ERROR_STOP=1
```

| Apa | Alamat |
|---|---|
| Web | http://localhost:5173 |
| API health | http://localhost:8080/api/v1/health |
| Postgres | `localhost:5433` (user / pass / db: `projecthub`) |
| Adminer | http://localhost:8081 (jalankan `make tools` dulu) |

**Akun** (password awal semua `password123`, email `nama@dipainhouse.com`):

| Role global | Akses proyek | Contoh akun |
|---|---|---|
| Admin | Semua proyek + Dashboard Admin | `admin@` |
| PM | Semua proyek, bisa membuat proyek | `yovi@`, `rafly@`, `syavira@`, `dianing@` |
| BOD | Semua proyek (baca) | `pujiari@`, `zaky@` |
| FED, UI/UX, GD, MG, 3D, BD, HR, SOSMED | Hanya proyek tempat di-assign | `azka@` (FED), `rakha@` (UI/UX), `farhan@` (GD), ... |

Daftar lengkap ada di Dashboard Admin, User & Role. User baru ditambahkan Admin dari halaman itu (password sementara).
`make seed` mengisi ulang akun contoh lama dan menghapus data; untuk tim, cukup jalankan sekali di awal.

### Online dari laptop (Cloudflare Tunnel)

Alamat: **https://dipa.claszycat.web.id** (selama laptop & Docker menyala).

```bash
make online          # matikan mode dev, build FE+BE produksi, nyalakan app di localhost:8088
make online-rebuild  # setelah ubah kode: build ulang app tanpa cache
make offline         # matikan
make online-quick    # cadangan: alamat acak *.trycloudflare.com kalau domain bermasalah
```

Tanpa `make` (PowerShell): `docker compose down`, lalu `docker compose -f docker-compose.online.yml up -d --build`.

- Domain dilayani tunnel Cloudflare **ProjectHubDipa** yang terpasang sebagai **Windows service** `cloudflared`
  (menyala sendiri saat laptop hidup). Route di Cloudflare: `dipa.claszycat.web.id` ke `http://localhost:8088`.
- Kalau muncul **502 Bad Gateway**: tunnel jalan tapi app belum menyala. Jalankan `make online`.
- Ganti token tunnel (mis. bocor): Cloudflare, Tunnels, ProjectHubDipa, **Rotate token**, lalu di PowerShell Administrator:
  `cloudflared.exe service uninstall` lalu `cloudflared.exe service install <token-baru>`. Jangan simpan token di repo.
- Data sama dengan mode dev (database & `api/uploads`). Jangan jalankan `make up` dan `make online` bersamaan.
- Laptop jangan sleep. Login dibatasi 10 percobaan/menit per IP; cookie hanya lewat HTTPS.

Hot reload sudah aktif. Ubah file di `api/` maka server Go otomatis rebuild (air), dan ubah file di `web/` maka browser otomatis refresh (Vite).

### Perintah

| `make` | Tanpa make | Fungsi |
|---|---|---|
| `make up` | `docker compose up --build` | Jalankan semua service |
| `make down` | `docker compose down` | Matikan |
| `make logs` | `docker compose logs -f api web` | Lihat log |
| `make seed` | lihat di atas | Isi ulang data demo (menghapus data lama) |
| `make seed-demo` | `Get-Content seed/demo-project.sql \| docker compose exec -T db psql -U projecthub -d projecthub -v ON_ERROR_STOP=1` | Tambah 1 proyek demo "Kartu Pintar Collect" (3 MoM dari transkrip Fathom, 8 keputusan termasuk 2 yang digantikan). Tidak menghapus data lain |
| `make reset-db` | `docker compose down -v` lalu `up` | Hapus database total |
| `make psql` | `docker compose exec db psql -U projecthub -d projecthub` | Masuk ke psql |
| `make migration name=xxx` | | Buat file migrasi baru di `api/migrations` |

Migrasi otomatis dijalankan setiap kali API start, jadi cukup tambahkan file `.sql` baru di `api/migrations/`.

> **Catatan Windows:** `make` tidak terpasang secara default. Pakai kolom "Tanpa make", atau install lewat `winget install GnuWin32.Make` / Git Bash.

---

## Setup GitHub (private)

```bash
git init -b main
git add .
git commit -m "chore: kerangka awal Project Hub"
# buat repo private (pilih salah satu):
#   a) github.com → New repository → Private → nama: project-hub (jangan centang README)
#   b) gh repo create <org-atau-username>/project-hub --private --source=. --push
git remote add origin git@github.com:<org-atau-username>/project-hub.git
git push -u origin main
```

**Penting:** jalankan `docker compose up` sekali dulu sebelum commit pertama. Langkah ini membuat file `api/go.sum`, dan file itu **wajib ikut di-commit** karena CI butuh `go.sum`.

Setelah push:

1. **Settings → Collaborators** → undang 2 dev.
2. **Settings → Branches → Add rule** untuk `main`: centang *Require a pull request before merging* dan *Require status checks* (pilih job `api` dan `web` dari CI).
3. Buat **Projects (board)**, kolomnya mengikuti jadwal di `docs/PLAN.md`.

### Alur kerja

- `main` selalu siap demo. Tidak boleh push langsung ke `main`.
- Satu fitur dikerjakan di satu branch: `feat/mom-editor`, `fix/login-cookie`.
- PR di-review dev lain, CI harus hijau, lalu **squash merge**.
- `.env` tidak pernah di-commit. Yang di-commit hanya `.env.example`.

---

## Struktur

```
project-hub/
├─ api/                         Go + Fiber
│  ├─ cmd/server/main.go        entry point + daftar route
│  ├─ internal/
│  │  ├─ config/                baca env
│  │  ├─ db/                    koneksi pgx + jalankan migrasi
│  │  ├─ middleware/            auth JWT (cookie httpOnly)
│  │  └─ handler/               auth, projects, aturan akses (access.go)
│  └─ migrations/               file SQL goose (di-embed ke binary)
├─ web/                         React
│  └─ src/
│     ├─ api/                   client fetch, tipe (kontrak API), hooks React Query
│     ├─ components/            Layout, ui (Pill, Button, Card…), icons
│     ├─ pages/                 Login, ProjectList, project/* (Overview, …)
│     └─ lib/                   format tanggal, label status
├─ seed/seed.sql                data demo (fiktif)
├─ docs/                        PLAN.md, mockup.html
├─ docker-compose.yml           dev lokal
├─ docker-compose.prod.yml      deploy demo
└─ Dockerfile                   build production (React + Go jadi satu image)
```

**Kontrak API:** tipe di `web/src/api/types.ts` harus sama dengan tag JSON struct Go di `api/internal/handler/`. Kalau mengubah salah satunya, ubah juga yang lain di PR yang sama.

---

## Status

**Sudah jadi (kerangka):**

- Docker dev (Postgres, API hot reload, Vite), Makefile, CI GitHub Actions, Dockerfile production
- Skema database lengkap (semua tabel di PLAN) + data demo
- Login/logout (JWT di cookie httpOnly), `GET /auth/me`
- `GET /projects` (filter status/visibilitas/cari, jumlah perlu review, aktivitas terakhir, aturan visibilitas)
- `GET /projects/:id` (detail, anggota, link, 3 keputusan terakhir, hak akses)
- UI: layout sidebar + topbar, dark mode, Login, Daftar proyek, header proyek + tab, Overview

**Berikutnya** (urutan sesuai jadwal di PLAN):

1. Anggota proyek (`/projects/:id/members`), buat/edit proyek
2. CRUD MoM + versi, halaman Meeting Notes
3. `POST /moms/:id/analyze` (AI) + panel review di Editor MoM
4. Verify/publish, Decision History (supersedes)
5. Full-text search
6. Centang action item, tambah link
