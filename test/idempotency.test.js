import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

test('duplicate submission_id sent sequentially or concurrently creates one lead and one email', async () => {
  const t = await startTestServer();
  try {
    const payload = {
      name: 'Double Tapper',
      email: 'double@mail.example',
      message: 'Please call me',
      submission_id: 'sub-12345',
    };

    // Concurrent double-tap
    const [r1, r2] = await Promise.all([
      t.request('/api/leads', { method: 'POST', body: payload }),
      t.request('/api/leads', { method: 'POST', body: payload }),
    ]);

    assert.ok(r1.status === 200 || r1.status === 201);
    assert.ok(r2.status === 200 || r2.status === 201);
    assert.equal(r1.body.id, r2.body.id);

    // Sequential retry
    const r3 = await t.request('/api/leads', { method: 'POST', body: payload });
    assert.equal(r3.status, 200);
    assert.equal(r3.body.id, r1.body.id);

    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  } finally {
    await t.close();
  }
});

test('submissions without submission_id are still accepted independently', async () => {
  const t = await startTestServer();
  try {
    const r1 = await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'One', email: 'one@mail.example', message: 'First' },
    });
    const r2 = await t.request('/api/leads', {
      method: 'POST',
      body: { name: 'Two', email: 'two@mail.example', message: 'Second' },
    });
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    assert.notEqual(r1.body.id, r2.body.id);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 2);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 2);
  } finally {
    await t.close();
  }
});
