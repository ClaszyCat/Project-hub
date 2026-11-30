# Shortcut perintah. Di Windows tanpa `make`, lihat padanan docker compose di README.
.PHONY: up down logs ps tools seed seed-demo reset-db psql migration build-prod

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
