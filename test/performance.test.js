import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('GET /api/leads avoids N+1 queries and returns owner_name and notes_count', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
    addUser(t.db, { id: 2, role: 'member', team: 'sales' });

    const insertLead = t.db.prepare(
      'INSERT INTO leads (name, email, message, team, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const insertNote = t.db.prepare(
      'INSERT INTO notes (lead_id, author_id, body, content) VALUES (?, ?, ?, ?)',
    );

    for (let i = 0; i < 100; i++) {
      const ownerId = i % 2 === 0 ? 2 : null;
      const createdAt = new Date(Date.UTC(2026, 4, 1, 10, i)).toISOString();
      const { lastInsertRowid } = insertLead.run(`Lead ${i}`, `l${i}@mail.example`, 'Hello', 'sales', ownerId, createdAt);
      for (let n = 0; n < i % 3; n++) {
        insertNote.run(lastInsertRowid, 2, `Note ${n}`, `Note ${n}`);
      }
    }

    let queryCount = 0;
    const originalPrepare = t.db.prepare.bind(t.db);
    t.db.prepare = (sql) => {
      queryCount += 1;
      return originalPrepare(sql);
    };

    const res = await t.request('/api/leads', { userId: 1 });
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 100);

    // 1 query for auth (requireUser) + 1 query for the leads list.
    assert.ok(queryCount <= 2, `Expected <= 2 SQL queries for 100 leads, got ${queryCount}`);

    // Lead 99 is newest (owner null, 99 % 3 = 0 notes)
    const lead99 = res.body.find((l) => l.name === 'Lead 99');
    assert.equal(lead99.owner_name, null);
    assert.equal(lead99.notes_count, 0);

    // Lead 98 has owner User 2 and 98 % 3 = 2 notes
    const lead98 = res.body.find((l) => l.name === 'Lead 98');
    assert.equal(lead98.owner_name, 'User 2');
    assert.equal(lead98.notes_count, 2);
  } finally {
    await t.close();
  }
});
