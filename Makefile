# Shortcut perintah. Di Windows tanpa `make`, lihat padanan docker compose di README.
.PHONY: up down logs ps tools seed seed-demo reset-db psql migration build-prod online online-rebuild online-url offline

up:
	docker compose up --build

down:
	docker compose down

logs:
	docker compose logs -f api web

ps:
	docker compose ps

tools:
	docker compose --profile tools up -d adminer

seed:
	docker compose exec -T db psql -U projecthub -d projecthub -v ON_ERROR_STOP=1 < seed/seed.sql

# Tambah 1 proyek demo (alur MoM terbaru + Decision History) tanpa menghapus data lain
seed-demo:
	docker compose exec -T db psql -U projecthub -d projecthub -v ON_ERROR_STOP=1 < seed/demo-project.sql

reset-db:
	docker compose down -v
	docker compose up -d --build
	@echo "Tunggu API selesai migrasi, lalu jalankan: make seed"

psql:
	docker compose exec db psql -U projecthub -d projecthub

# contoh: make migration name=add_comments_index
migration:
	docker compose exec api sh -c "go run github.com/pressly/goose/v3/cmd/goose@v3.21.1 -dir migrations create $(name) sql"

build-prod:
	docker compose -f docker-compose.prod.yml build

# Online dari laptop lewat Cloudflare Tunnel (lihat docker-compose.online.yml)
online:
	docker compose down
	docker compose -f docker-compose.online.yml up -d --build
	@echo "Tunggu sebentar, lalu jalankan: make online-url"

# Build ulang app tanpa cache lalu ganti container app saja (tunnel & alamat tetap)
online-rebuild:
	docker compose -f docker-compose.online.yml build --no-cache app
	docker compose -f docker-compose.online.yml up -d --no-deps app

online-url:
	@docker compose -f docker-compose.online.yml logs tunnel 2>&1 | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1

offline:
	docker compose -f docker-compose.online.yml down
