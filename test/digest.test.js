import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('digest includes leads between 00:00 and 05:29 IST when server timezone is UTC', () => {
  const script = `
    import assert from 'node:assert/strict';
    import { openDb, migrate } from './server/db.js';
    import { runDigest, digestWindow } from './server/lib/digest.js';
    import { createMailer } from './server/lib/mailer.js';

    const db = openDb(':memory:');
    migrate(db);
    const insert = db.prepare('INSERT INTO leads (name, email, message, team, created_at) VALUES (?, ?, ?, ?, ?)');

    // 2026-05-01 00:30 IST = 2026-04-30 19:00 UTC (missed before fix on UTC servers)
    insert.run('Early IST', 'early@mail.example', 'Hi', 'sales', '2026-04-30T19:00:00.000Z');
    // 2026-05-01 23:30 IST = 2026-05-01 18:00 UTC (late night IST)
    insert.run('Late IST', 'late@mail.example', 'Hi', 'sales', '2026-05-01T18:00:00.000Z');
    // 2026-05-01 23:59:59.999 IST = 2026-05-01 18:29:59.999 UTC (boundary inside)
    insert.run('End Boundary', 'end@mail.example', 'Hi', 'sales', '2026-05-01T18:29:59.999Z');
    // 2026-04-30 23:59:59.999 IST = 2026-04-30 18:29:59.999 UTC (previous day, excluded)
    insert.run('Before Window', 'before@mail.example', 'Hi', 'sales', '2026-04-30T18:29:59.999Z');
    // 2026-05-02 00:00:00.000 IST = 2026-05-01 18:30:00.000 UTC (next day, excluded)
    insert.run('After Window', 'after@mail.example', 'Hi', 'sales', '2026-05-01T18:30:00.000Z');

    // Run scheduler at 2026-05-02 09:00 IST = 2026-05-02 03:30 UTC
    const now = new Date('2026-05-02T03:30:00.000Z');
    const win = digestWindow(now);
    assert.equal(win.ymd, '2026-05-01');
    assert.equal(win.start.toISOString(), '2026-04-30T18:30:00.000Z');
    assert.equal(win.end.toISOString(), '2026-05-01T18:29:59.999Z');

    const result = await runDigest(db, createMailer(db, { delayMs: 0 }), now);
    assert.equal(result.date, '2026-05-01');
    assert.equal(result.count, 3);
    assert.deepEqual(
      result.leads.map((l) => l.name),
      ['Early IST', 'Late IST', 'End Boundary'],
    );
  `;

  execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: rootDir,
    env: { ...process.env, TZ: 'UTC' },
    stdio: 'pipe',
  });
});
