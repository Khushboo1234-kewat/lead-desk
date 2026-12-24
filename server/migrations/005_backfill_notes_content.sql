-- Backfill notes.content from notes.body for rows missed by 003_notes_content.sql,
-- which mistakenly filtered `WHERE content IS NOT NULL`.
UPDATE notes SET content = body WHERE content IS NULL;
