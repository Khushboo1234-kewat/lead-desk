import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';
import { createMailer } from '../server/lib/mailer.js';

async function listen(app) {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    async request(path, { method = 'GET', body } = {}) {
      const res = await fetch(base + path, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
    close: () => new Promise((r) => server.close(r)),
  };
}

test('leadsToday persists across multiple app instances and restarts', async () => {
  const db = openDb(':memory:');
  migrate(db);
  const now = new Date('2026-05-10T10:00:00.000+05:30');
  const clock = () => now;

  // Simulate two separate Lambda containers sharing the same database.
  const instanceA = await listen(createApp({ db, mailer: createMailer(db, { delayMs: 0 }), clock }));
  const instanceB = await listen(createApp({ db, mailer: createMailer(db, { delayMs: 0 }), clock }));

  try {
    await instanceA.request('/api/leads', {
      method: 'POST',
      body: { name: 'One', email: 'one@mail.example', message: 'Hi' },
    });
    await instanceA.request('/api/leads', {
      method: 'POST',
      body: { name: 'Two', email: 'two@mail.example', message: 'Hello' },
    });

    const statsA = await instanceA.request('/api/stats');
    const statsB = await instanceB.request('/api/stats');
    assert.equal(statsA.body.leadsToday, 2);
    assert.equal(statsB.body.leadsToday, 2);
  } finally {
    await instanceA.close();
    await instanceB.close();
  }
});

test('leadsToday resets at IST midnight even before any new lead arrives', async () => {
  const db = openDb(':memory:');
  migrate(db);
  let now = new Date('2026-05-10T23:30:00.000+05:30');
  const instance = await listen(createApp({ db, mailer: createMailer(db, { delayMs: 0 }), clock: () => now }));

  try {
    await instance.request('/api/leads', {
      method: 'POST',
      body: { name: 'Night', email: 'night@mail.example', message: 'Hi' },
    });
    assert.equal((await instance.request('/api/stats')).body.leadsToday, 1);

    // Advance past IST midnight (2026-05-11 00:05 IST).
    now = new Date('2026-05-11T00:05:00.000+05:30');
    assert.equal((await instance.request('/api/stats')).body.leadsToday, 0);
  } finally {
    await instance.close();
  }
});
