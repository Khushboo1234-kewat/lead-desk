import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('managers only see and access leads in their own team', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
    addUser(t.db, { id: 2, role: 'manager', team: 'sales' });
    addUser(t.db, { id: 3, role: 'manager', team: 'accounts' });

    const salesRes = await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'Sales Lead', email: 's@mail.example', message: 'Quote', team: 'sales' },
    });
    const accountsRes = await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'Accounts Lead', email: 'a@mail.example', message: 'Invoice', team: 'accounts' },
    });

    // Sales manager list only contains sales leads.
    const salesList = await t.request('/api/leads', { userId: 2 });
    assert.equal(salesList.status, 200);
    assert.deepEqual(
      salesList.body.map((l) => l.id),
      [salesRes.body.id],
    );

    // Accounts manager list only contains accounts leads.
    const accountsList = await t.request('/api/leads', { userId: 3 });
    assert.equal(accountsList.status, 200);
    assert.deepEqual(
      accountsList.body.map((l) => l.id),
      [accountsRes.body.id],
    );

    // Admin still sees both.
    const adminList = await t.request('/api/leads', { userId: 1 });
    assert.equal(adminList.body.length, 2);

    // Sales manager cannot fetch or add notes to an accounts lead by ID.
    const detailRes = await t.request(`/api/leads/${accountsRes.body.id}`, { userId: 2 });
    assert.equal(detailRes.status, 404);

    const noteRes = await t.request(`/api/leads/${accountsRes.body.id}/notes`, {
      method: 'POST',
      userId: 2,
      body: { text: 'Should be blocked' },
    });
    assert.equal(noteRes.status, 404);
  } finally {
    await t.close();
  }
});

test('members cannot fetch or add notes to another member lead by ID', async () => {
  const t = await startTestServer();
  try {
    addUser(t.db, { id: 1, role: 'member', team: 'sales' });
    addUser(t.db, { id: 2, role: 'member', team: 'sales' });

    const { lastInsertRowid } = t.db
      .prepare('INSERT INTO leads (name, email, message, team, owner_id) VALUES (?, ?, ?, ?, ?)')
      .run('Owned Lead', 'owned@mail.example', 'Hi', 'sales', 2);

    const detailRes = await t.request(`/api/leads/${lastInsertRowid}`, { userId: 1 });
    assert.equal(detailRes.status, 404);

    const noteRes = await t.request(`/api/leads/${lastInsertRowid}/notes`, {
      method: 'POST',
      userId: 1,
      body: { text: 'Unauthorized note' },
    });
    assert.equal(noteRes.status, 404);
  } finally {
    await t.close();
  }
});
