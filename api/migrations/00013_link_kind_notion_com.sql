-- +goose Up
-- Link Notion domain app.notion.com sebelumnya tercatat "other".
UPDATE document_links SET kind = 'notion' WHERE kind = 'other' AND lower(url) LIKE '%notion.com%';

-- +goose Down
SELECT 1;
