import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { openDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';
import { createMailer } from '../server/lib/mailer.js';

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'migrations');

test('notes created before migration 003 retain their text after all migrations run', async () => {
  const db = openDb(':memory:');
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');

  // Apply 001 and 002 (simulating production state before migration 003).
  for (const file of ['001_init.sql', '002_notes.sql']) {
    db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
    db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(file, new Date().toISOString());
  }

  db.prepare('INSERT INTO users (id, name, email, role, team) VALUES (?, ?, ?, ?, ?)').run(
    1,
    'Asha Rao',
    'asha@test.example',
    'admin',
    'sales',
  );
  const { lastInsertRowid: leadId } = db
    .prepare('INSERT INTO leads (name, email, message, team) VALUES (?, ?, ?, ?)')
    .run('Pre-migration Lead', 'lead@mail.example', 'Hello', 'sales');
  db.prepare('INSERT INTO notes (lead_id, author_id, body) VALUES (?, ?, ?)').run(
    leadId,
    1,
    'Customer asked for a callback on Monday.',
  );

  // Apply 003 (the buggy production migration) and record it as already run.
  db.exec(readFileSync(join(migrationsDir, '003_notes_content.sql'), 'utf8'));
  db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(
    '003_notes_content.sql',
    new Date().toISOString(),
  );

  // Also insert a note that already has content set to verify backfill does not overwrite it.
  db.prepare('INSERT INTO notes (lead_id, author_id, body, content) VALUES (?, ?, ?, ?)').run(
    leadId,
    1,
    'Old body',
    'Updated content',
  );

  // Run pending migrations (should apply backfill without editing 003).
  migrate(db);

  const app = createApp({ db, mailer: createMailer(db, { delayMs: 0 }) });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/leads/${leadId}`, {
      headers: { 'x-user-id': '1' },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.notes.length, 2);
    assert.equal(body.notes[0].text, 'Customer asked for a callback on Monday.');
    assert.equal(body.notes[1].text, 'Updated content');
  } finally {
    await new Promise((r) => server.close(r));
  }
});
