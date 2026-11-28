-- +goose Up
-- Skema awal Project Hub. Status/role memakai TEXT + CHECK (lebih mudah diubah daripada ENUM).

CREATE TABLE users (
    id            BIGSERIAL PRIMARY KEY,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL DEFAULT 'staf' CHECK (role IN ('admin', 'pm', 'staf')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE clients (
    id         BIGSERIAL PRIMARY KEY,
    name       TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE projects (
    id          BIGSERIAL PRIMARY KEY,
    client_id   BIGINT NOT NULL REFERENCES clients(id),
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'selesai', 'ditunda')),
    visibility  TEXT NOT NULL DEFAULT 'internal' CHECK (visibility IN ('internal', 'restricted')),
    created_by  BIGINT REFERENCES users(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE services (
    id   BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE project_services (
    project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    service_id BIGINT NOT NULL REFERENCES services(id),
    PRIMARY KEY (project_id, service_id)
);

-- role di sini = role di proyek (bisa beda dengan role global user)
CREATE TABLE project_members (
    project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role       TEXT NOT NULL CHECK (role IN ('pm', 'staf')),
    added_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, user_id)
);
CREATE INDEX idx_project_members_user ON project_members(user_id);

-- MoM: draft -> review (sudah dianalisis AI) -> published (diverifikasi PM)
CREATE TABLE moms (
    id              BIGSERIAL PRIMARY KEY,
    project_id      BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    meeting_date    DATE NOT NULL,
    status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published')),
    fathom_url      TEXT,
    current_version INT NOT NULL DEFAULT 1,
    created_by      BIGINT NOT NULL REFERENCES users(id),
    published_by    BIGINT REFERENCES users(id),
    published_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_moms_project ON moms(project_id, updated_at DESC);

-- Setiap simpan setelah terbit = versi baru (version control MoM)
CREATE TABLE mom_versions (
    id            BIGSERIAL PRIMARY KEY,
    mom_id        BIGINT NOT NULL REFERENCES moms(id) ON DELETE CASCADE,
    version       INT NOT NULL,
    participants  JSONB NOT NULL DEFAULT '[]',  -- [{userId, name}]
    scope_of_work JSONB NOT NULL DEFAULT '[]',  -- [{assigneeId, task, dueDate}]
    note          TEXT NOT NULL DEFAULT '',
    transcript    TEXT NOT NULL DEFAULT '',     -- paste manual dari Fathom (opsional)
    created_by    BIGINT NOT NULL REFERENCES users(id),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    search_tsv    tsvector GENERATED ALWAYS AS (
                      to_tsvector('simple', note || ' ' || transcript)) STORED,
    UNIQUE (mom_id, version)
);
CREATE INDEX idx_mom_versions_search ON mom_versions USING GIN (search_tsv);

-- Item hasil MoM: keputusan, action item (dari Scope of Work), referensi file
CREATE TABLE mom_items (
    id             BIGSERIAL PRIMARY KEY,
    mom_id         BIGINT NOT NULL REFERENCES moms(id) ON DELETE CASCADE,
    mom_version_id BIGINT REFERENCES mom_versions(id) ON DELETE SET NULL,
    project_id     BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    type           TEXT NOT NULL CHECK (type IN ('decision', 'action', 'reference')),
    title          TEXT NOT NULL,
    reason         TEXT,
    assignee_id    BIGINT REFERENCES users(id),
    due_date       DATE,
    url            TEXT,
    status         TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested', 'verified', 'rejected')),
    source         TEXT NOT NULL DEFAULT 'ai' CHECK (source IN ('ai', 'manual', 'sow')),
    supersedes_id  BIGINT REFERENCES mom_items(id),  -- keputusan lama yang digantikan
    verified_by    BIGINT REFERENCES users(id),
    verified_at    TIMESTAMPTZ,
    is_done        BOOLEAN NOT NULL DEFAULT false,
    done_by        BIGINT REFERENCES users(id),
    done_at        TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    search_tsv     tsvector GENERATED ALWAYS AS (
                       to_tsvector('simple', title || ' ' || coalesce(reason, ''))) STORED
);
CREATE INDEX idx_mom_items_project ON mom_items(project_id, type, status);
CREATE INDEX idx_mom_items_search ON mom_items USING GIN (search_tsv);

-- Log setiap pemanggilan AI (audit + bandingkan versi prompt)
CREATE TABLE ai_runs (
    id             BIGSERIAL PRIMARY KEY,
    mom_version_id BIGINT NOT NULL REFERENCES mom_versions(id) ON DELETE CASCADE,
    model          TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    output         JSONB,
    warnings       JSONB NOT NULL DEFAULT '[]',
    error          TEXT,
    latency_ms     INT,
    created_by     BIGINT REFERENCES users(id),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE document_links (
    id         BIGSERIAL PRIMARY KEY,
    project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    mom_id     BIGINT REFERENCES moms(id) ON DELETE CASCADE,  -- NULL = link tingkat proyek
    label      TEXT NOT NULL,
    url        TEXT NOT NULL,
    kind       TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('figma', 'notion', 'drive', 'fathom', 'other')),
    added_by   BIGINT REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Opsional di MVP
CREATE TABLE comments (
    id         BIGSERIAL PRIMARY KEY,
    project_id BIGINT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    item_id    BIGINT REFERENCES mom_items(id) ON DELETE CASCADE,
    user_id    BIGINT NOT NULL REFERENCES users(id),
    body       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE IF EXISTS comments;
DROP TABLE IF EXISTS document_links;
DROP TABLE IF EXISTS ai_runs;
DROP TABLE IF EXISTS mom_items;
DROP TABLE IF EXISTS mom_versions;
DROP TABLE IF EXISTS moms;
DROP TABLE IF EXISTS project_members;
DROP TABLE IF EXISTS project_services;
DROP TABLE IF EXISTS services;
DROP TABLE IF EXISTS projects;
DROP TABLE IF EXISTS clients;
DROP TABLE IF EXISTS users;
