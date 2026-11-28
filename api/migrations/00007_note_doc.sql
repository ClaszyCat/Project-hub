-- +goose Up
-- Note MoM sebagai dokumen kaya (format Tiptap/ProseMirror JSON).
-- Kolom note (teks polos) tetap ada dan selalu diisi server dari note_doc,
-- jadi full-text search dan prompt AI tidak berubah.
ALTER TABLE mom_versions ADD COLUMN note_doc JSONB;

-- Note lama -> dokumen: satu paragraf per baris (baris kosong dilewati).
UPDATE mom_versions v SET note_doc = jsonb_build_object(
    'type', 'doc',
    'content', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                   'type', 'paragraph',
                   'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', line)))
               ORDER BY n)
        FROM unnest(string_to_array(v.note, E'\n')) WITH ORDINALITY AS t(line, n)
        WHERE btrim(line) <> ''), '[]'::jsonb))
WHERE note_doc IS NULL;

-- +goose Down
ALTER TABLE mom_versions DROP COLUMN note_doc;
