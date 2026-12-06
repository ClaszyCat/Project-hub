# Project Hub

Semua MoM, keputusan, dan action item proyek Dipa Inhouse, di satu tempat per proyek.

PM menempel transkrip Fathom, AI menyusun MoM dan menyarankan keputusan, lalu PM memeriksa setiap item sebelum terbit. Yang sudah terbit masuk ke Decision History, jadi siapa pun di tim (termasuk orang baru) bisa menemukan konteksnya tanpa bertanya ke sana-sini.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="web/public/guide/proyek-dark.webp">
    <img src="web/public/guide/proyek-light.webp" alt="Halaman proyek Project Hub: tab Overview, Meeting Notes, Decision History" width="860">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/ClaszyCat/Project-hub/actions/workflows/ci.yml"><img src="https://github.com/ClaszyCat/Project-hub/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/React-Vite%20%2B%20TS-61dafb" alt="React">
  <img src="https://img.shields.io/badge/Go-Fiber-00add8" alt="Go">
  <img src="https://img.shields.io/badge/PostgreSQL-16-336791" alt="PostgreSQL">
</p>

---

## Isi

- [Fitur](#fitur)
- [Menjalankan di lokal](#menjalankan-di-lokal)
- [Online dari laptop](#online-dari-laptop-cloudflare-tunnel)
- [Perintah](#perintah)
- [Konfigurasi](#konfigurasi)
- [Struktur](#struktur)
- [Alur kerja](#alur-kerja)
- [Rencana](#rencana)

## Fitur

| | |
|---|---|
| **MoM dari transkrip Fathom** | Tempel transkrip atau ringkasan. AI mengisi judul, tanggal, peserta, dan Scope of Work (task, PIC, tenggat). Nama pembicara dicocokkan ke anggota proyek. |
| **Review AI, PM yang memutuskan** | Tiap saran tampil sebagai kartu dengan kutipan transkrip: **Setujui**, **Edit**, atau **Tolak**. Bagian *Perlu perhatian* menandai task tanpa tenggat, keputusan tanpa alasan, keputusan yang bertentangan dengan yang lama, dan hal yang dibahas tapi belum dicatat. |
| **Decision History** | Timeline keputusan yang sudah terbit, masing-masing dengan link ke MoM sumbernya. Keputusan yang menggantikan keputusan lama ditandai. |
| **Action item** | Dibuat otomatis dari Scope of Work. PIC atau PM yang mencentang. |
| **Bagikan** | Preview pesan bisa diedit, lalu **Salin** atau **Kirim ke Telegram**. |
| **Pencarian** | <kbd>Ctrl</kbd> + <kbd>K</kbd> mencari proyek, MoM, dan keputusan. Di tab Decision History, pencarian khusus satu proyek. |
| **Lampiran** | Foto (maks 2 MB) dan PDF (maks 10 MB) per MoM. |
| **Akses per divisi** | Admin, PM, dan BOD melihat semua proyek; divisi lain hanya proyek tempat mereka di-assign. Visibilitas: Internal, Restricted, Client. |
| **Dashboard Admin** | Tambah user dengan password sementara, ganti role, nonaktifkan, reset password, kelola layanan kantor dan koneksi LLM. |
| **Nyaman dipakai** | Light & dark mode, responsif sampai HP, dan halaman Panduan di dalam app (`/panduan`). |

> AI tidak pernah memverifikasi sendiri. Tidak ada yang masuk ke MoM atau Decision History tanpa persetujuan PM.

## Menjalankan di lokal

Prasyarat: **Docker Desktop** dan **Git**. Go dan Node tidak perlu diinstal karena semuanya jalan di container.

```bash
cp .env.example .env        # PowerShell: copy .env.example .env
docker compose up --build   # atau: make up
```

Setelah log API menampilkan `Project Hub API jalan di :8080`, buka terminal baru lalu isi data demo:

```bash
make seed        # mengisi ulang data + akun contoh (menghapus data lama)
make seed-demo   # opsional: proyek "Kartu Pintar Collect" (3 MoM, 8 keputusan)
```

<details>
<summary>Tanpa <code>make</code> (PowerShell)</summary>

```powershell
Get-Content seed/seed.sql | docker compose exec -T db psql -U projecthub -d projecthub -v ON_ERROR_STOP=1
Get-Content seed/demo-project.sql | docker compose exec -T db psql -U projecthub -d projecthub -v ON_ERROR_STOP=1
```

`make` tidak terpasang default di Windows: `winget install GnuWin32.Make`, atau pakai Git Bash.
</details>

| Apa | Alamat |
|---|---|
| Web | http://localhost:5173 |
| API health | http://localhost:8080/api/v1/health |
| Postgres | `localhost:5433` (user / pass / db: `projecthub`) |
| Adminer | http://localhost:8081 (`make tools`) |

Hot reload aktif: ubah `api/` maka server Go rebuild (air), ubah `web/` maka browser refresh (Vite). Migrasi jalan otomatis setiap API start.

### Akun contoh

Password awal semua akun `password123`, email `nama@dipainhouse.com`. Saat pertama masuk, user diminta membuat password baru.

| Role global | Akses proyek | Contoh |
|---|---|---|
| Admin | Semua proyek + Dashboard Admin | `admin@` |
| PM | Semua proyek, bisa membuat proyek | `yovi@`, `rafly@`, `syavira@`, `dianing@` |
| BOD | Semua proyek (baca) | `pujiari@`, `zaky@` |
| FED, UI/UX, GD, MG, 3D, BD, HR, SOSMED | Hanya proyek tempat di-assign | `azka@` (FED), `rakha@` (UI/UX), `farhan@` (GD) |

Tidak ada pendaftaran mandiri. User baru ditambahkan Admin di **Dashboard Admin › User & Role**.

## Online dari laptop (Cloudflare Tunnel)

Alamat: **https://dipa.claszycat.web.id** (selama laptop & Docker menyala).

```bash
make online          # matikan mode dev, build FE+BE produksi, nyalakan app di localhost:8088
make online-rebuild  # setelah ubah kode: build ulang app tanpa cache
make offline         # matikan
make online-quick    # cadangan: alamat acak *.trycloudflare.com
```

<details>
<summary>Catatan tunnel</summary>

- Domain dilayani tunnel Cloudflare **ProjectHubDipa**, terpasang sebagai Windows service `cloudflared`. Route: `dipa.claszycat.web.id` ke `http://localhost:8088`.
- **502 Bad Gateway** berarti tunnel jalan tapi app belum menyala. Jalankan `make online`.
- Ganti token: Cloudflare › Tunnels › ProjectHubDipa › **Rotate token**, lalu di PowerShell Administrator jalankan `cloudflared.exe service uninstall` kemudian `cloudflared.exe service install <token-baru>`. Jangan simpan token di repo.
- Database dan `api/uploads` sama dengan mode dev. Jangan jalankan `make up` dan `make online` bersamaan.
- Laptop jangan sleep. Login dibatasi 10 percobaan/menit per IP; cookie hanya lewat HTTPS.
</details>

## Perintah

| `make` | Fungsi |
|---|---|
| `make up` / `make down` | Jalankan / matikan semua service |
| `make logs` | Log API dan web |
| `make seed` | Isi ulang data demo (**menghapus data lama**) |
| `make seed-demo` | Tambah proyek demo tanpa menghapus data lain |
| `make reset-db` | Hapus database total |
| `make psql` | Masuk ke psql |
| `make migration name=xxx` | Buat file migrasi baru di `api/migrations` |
| `make build-prod` | Build image produksi |

## Konfigurasi

Salin `.env.example` ke `.env`. `.env` tidak pernah di-commit.

| Variabel | Keterangan |
|---|---|
| `JWT_SECRET` | String acak panjang untuk menandatangani sesi |
| `COOKIE_SECURE` | `true` kalau lewat HTTPS |
| `API_PORT` | Port host API (default `8080`) |
| `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` | API yang kompatibel dengan OpenAI. `LLM_MODEL` boleh kosong (model pertama dipakai otomatis). Admin bisa mengubahnya di app tanpa restart. |
| `DB_PASSWORD` | Hanya untuk `docker-compose.prod.yml` |

File unggahan disimpan di `UPLOAD_DIR` (default `api/uploads`, produksi `/data/uploads`). Backup bersama volume database.

## Struktur

```
project-hub/
├─ api/                    Go + Fiber
│  ├─ cmd/server/          entry point + route
│  ├─ internal/
│  │  ├─ ai/               client LLM, draf MoM, analisis, parser transkrip Fathom
│  │  ├─ handler/          auth, proyek, MoM, review, pencarian, admin, aturan akses
│  │  ├─ middleware/       auth JWT (cookie httpOnly)
│  │  └─ config/, db/      env, koneksi pgx + migrasi
│  └─ migrations/          file SQL goose (di-embed ke binary)
├─ web/                    React (Vite, TS, React Router, TanStack Query, Tailwind v4)
│  └─ src/
│     ├─ api/              client fetch, tipe (kontrak API), hooks
│     ├─ components/       Layout, UI, ikon, modal
│     ├─ pages/            Login, ProjectList, project/*, admin/*, Guide
│     └─ lib/              format, role, visibilitas
├─ seed/                   data demo (fiktif)
├─ docs/                   PLAN.md, mockup.html
├─ docker-compose.yml         dev lokal
├─ docker-compose.online.yml  online lewat Cloudflare Tunnel
├─ docker-compose.prod.yml    deploy ke VPS
└─ Dockerfile              build produksi (React + Go jadi satu image)
```

**Kontrak API:** tipe di `web/src/api/types.ts` harus sama dengan tag JSON struct Go di `api/internal/handler/`. Kalau mengubah salah satunya, ubah juga yang lain di PR yang sama.

## Alur kerja

- `main` selalu siap demo. Tidak boleh push langsung ke `main`.
- Satu perubahan, satu branch: `feat/...`, `fix/...`, `chore/...`, `docs/...`.
- Buka PR, CI harus hijau (`api`: vet, build, test; `web`: tsc + vite build), review, lalu **squash merge**.

## Rencana

- **v2: Handover.** Serah terima proyek antar PIC atau ke client. Untuk sekarang disembunyikan dari app.
- Rencana lain ada di [`docs/PLAN.md`](docs/PLAN.md). Mockup yang bisa diklik ada di [`docs/mockup.html`](docs/mockup.html).
