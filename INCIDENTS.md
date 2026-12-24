# Lead Desk — Incident Report

This document summarizes the root cause, investigation, fix, and regression test for each of the six reported problems in Lead Desk.

---

## 1. Late-night leads missing from the next morning's summary

**Report:** *"Leads that come in late at night are missing from the next morning's summary."*

### How I found it
I inspected `server/lib/digest.js` alongside the production notes in `README.md`. The README states the API runs on AWS Lambda in `ap-south-1` (Mumbai) and assumes the server clock is in IST. AWS Lambda always runs in UTC regardless of region, so I tested `digestWindow` and `runDigest` in a child process started with `TZ=UTC`.

### Root cause
In `digestWindow()` (`server/lib/digest.js`), the window start timestamp was parsed without a timezone offset:

```js
const start = new Date(`${ymd}T00:00:00`);
const end = new Date(`${ymd}T23:59:59.999+05:30`);
```

On a UTC runtime (AWS Lambda), `start` was interpreted as `YYYY-MM-DDT00:00:00.000Z` (**05:30 AM IST**) instead of `00:00:00 IST` (`prev_day T18:30:00.000Z`). As a result, leads arriving between **00:00 IST and 05:29:59.999 IST** (18:30–23:59 UTC — late night in UTC / after midnight in IST) were silently excluded from the daily summary.

### Fix
- Added an explicit `+05:30` offset to `start` (`new Date(\`${ymd}T00:00:00.000+05:30\`)`) and extracted a reusable `istDayRange(now)` helper in `server/lib/digest.js` so day boundaries never depend on the server's local timezone.
- Reused `istDayRange` inside `digestWindow(now)` for yesterday's IST calendar date.

### Verification
- Test: `test/digest.test.js` runs `digestWindow` and `runDigest` inside a Node subprocess with `TZ=UTC` and checks boundary timestamps around IST midnight.
- Before fix: failed (`start` resolved to `2026-05-01T00:00:00.000Z` instead of `2026-04-30T18:30:00.000Z`).
- After fix: passes and includes leads from `00:00 IST` through `23:59:59.999 IST` while excluding adjacent days.

---

## 2. "Leads today" counter drops back to zero in production

**Report:** *"The Leads today counter sometimes drops back to zero on the live site. It works fine on the developer's laptop."*

### How I found it
I read `server/app.js` and compared it with the README's production architecture notes (multiple Lambda instances running concurrently; idle containers frozen and recycled).

### Root cause
`leadsToday` and `counterDay` were stored in process memory inside `createApp()` instead of in SQLite:
- On a developer's laptop there is a single long-lived Node process, so the counter looks right.
- In production, a `POST /api/leads` handled by Lambda instance A only increments instance A's memory. When `GET /api/stats` hits instance B (or a cold-started container), it returns `0`.
- In addition, `clock().toDateString()` depended on the server's local timezone (UTC, not IST), and `GET /api/stats` did not reset the counter at midnight if no new lead had arrived yet.

### Fix
- Removed the in-memory `leadsToday` and `counterDay` state from `server/app.js`.
- Updated `GET /api/stats` to query `SELECT COUNT(*) AS count FROM leads WHERE created_at >= ? AND created_at <= ?` using `istDayRange(clock())`.
- Passed `clock().toISOString()` as `created_at` on `POST /api/leads` so writes match the injected clock (and produce the exact same UTC ISO-8601 format as SQLite's default in production).

### Verification
- Test: `test/stats.test.js` spins up two separate app instances sharing one database and also advances the clock past IST midnight.
- Before fix: failed (`instanceB` returned `0` instead of `2`, and counter stayed `1` instead of resetting to `0` after IST midnight).
- After fix: both tests pass.

---

## 3. Leads list takes several seconds to load

**Report:** *"The leads list takes several seconds to load now that we have a few hundred leads."*

### How I found it
I checked the `GET /api/leads` handler in `server/app.js` alongside the README note that every query against the hosted SQLite database costs ~10 ms of network round-trip latency.

### Root cause
`GET /api/leads` had an **N+1 query pattern**: after fetching all leads, it ran `leads.map(...)` and executed up to two separate SQL queries per lead:
- `SELECT name FROM users WHERE id = ?` (for `owner_name`)
- `SELECT COUNT(*) AS count FROM notes WHERE lead_id = ?` (for `notes_count`)

For 400 leads (~267 assigned), that produces ~668 sequential round trips — easily 6–8 seconds over a 10 ms/query connection. Additionally, `leads.created_at`, `leads(team, owner_id)`, and `notes.lead_id` had no indexes.

### Fix
- Replaced the per-row loop in `GET /api/leads` with a single SQL query using `LEFT JOIN users` and a grouped `LEFT JOIN` subquery on `notes` with `COALESCE(n.count, 0)`.
- Added `server/migrations/004_indexes.sql` to index `leads(created_at)`, `leads(team, owner_id)`, and `notes(lead_id)`.

### Verification
- Test: `test/performance.test.js` inserts 100 leads with mixed owners and notes, wraps `db.prepare` to count SQL queries during `GET /api/leads`, and verifies `owner_name` and `notes_count`.
- Before fix: failed (`Expected <= 2 SQL queries for 100 leads, got 152`).
- After fix: passes in 2 queries total (1 for `requireUser`, 1 for the leads list).

---

## 4. Sales manager can see Accounts team leads

**Report:** *"A sales manager says she can see leads that belong to the Accounts team."*

### How I found it
I checked `server/lib/access.js` and every route in `server/app.js` that reads or modifies leads.

### Root cause
There were two authorization gaps:
1. In `server/lib/access.js`, `manager` was grouped with `admin` (`if (user.role === 'admin' || user.role === 'manager') return { where: '1 = 1', params: [] };`), granting every manager access to leads from all teams.
2. In `server/app.js`, `GET /api/leads/:id` and `POST /api/leads/:id/notes` did not apply `leadScope(req.user)` at all, allowing any authenticated user (manager or member) to view or add notes to any lead by ID.

### Fix
- Updated `leadScope()` in `server/lib/access.js` so `manager` is scoped to `{ where: 'leads.team = ?', params: [user.team] }`, while `admin` retains full access and `member` remains scoped to their team's leads assigned to them or unassigned.
- Added a `findScopedLead()` helper in `server/app.js` that validates positive integer lead IDs and applies `leadScope(req.user)` to both `GET /api/leads/:id` and `POST /api/leads/:id/notes` (returning `404` for out-of-scope leads to avoid leaking existence across teams).
- Also guarded `req.body?.text` with a `typeof ... === 'string'` check in `POST /api/leads/:id/notes`.

### Verification
- Test: `test/access.test.js` checks list isolation for sales vs. accounts managers, full visibility for admins, and `404` responses when a manager or member tries to fetch or add notes to an out-of-scope lead by ID.
- Before fix: failed (sales manager saw `[2, 1]` instead of `[1]`, and member received `200` instead of `404` on another member's lead).
- After fix: both tests pass.

---

## 5. Lead notes show up empty after the latest database migration

**Report:** *"After the latest database migration, the notes on every lead show up empty."*

### How I found it
I read `server/migrations/003_notes_content.sql`, `server/seed.js`, and the note read/write queries in `server/app.js`.

### Root cause
`003_notes_content.sql` added a nullable `content` column to `notes`, then ran:

```sql
UPDATE notes SET content = body WHERE content IS NOT NULL;
```

Because newly added rows all have `content = NULL`, the `WHERE content IS NOT NULL` condition matched **zero rows**, leaving `content` empty on every pre-existing note while `GET /api/leads/:id` selects `notes.content AS text`.

Additionally, `server/seed.js` still inserted only into `body` (omitting `content`), so freshly seeded notes also showed up empty.

### Fix
- Left `server/migrations/003_notes_content.sql` **untouched** because migrations `001`–`003` have already run in production and are recorded in `schema_migrations`.
- Added a new migration `server/migrations/005_backfill_notes_content.sql`:
  ```sql
  UPDATE notes SET content = body WHERE content IS NULL;
  ```
- Updated `server/seed.js` so seeded notes populate both `body` and `content`.

### Verification
- Test: `test/notes-migration.test.js` applies migrations `001` and `002`, inserts a pre-migration note into `body`, applies `003` (marking it applied in `schema_migrations`), inserts another note with non-null `content`, runs `migrate(db)`, and fetches `GET /api/leads/:id`.
- Before fix: failed (`notes[0].text` was `null` instead of `'Customer asked for a callback on Monday.'`).
- After fix: passes, backfilling missing `content` without overwriting existing non-null `content`.

---

## 6. Duplicate thank-you messages and duplicate leads

**Report:** *"Some people get our thank-you message twice, and their lead shows up twice in the list."*

### How I found it
I traced `web/src/EnquiryForm.jsx`, `server/app.js` (`POST /api/leads`), and `server/migrations/001_init.sql`. The frontend already generated and sent a UUID `submission_id` per form submission, but the backend and schema ignored it.

### Root cause
1. `leads.submission_id` had no `UNIQUE` constraint or index in SQLite.
2. `POST /api/leads` called `await mailer.send(...)` **before** inserting into `leads`, with no deduplication.
3. On slow mobile connections, double-tapping Send (or a retry landing concurrently on another Lambda instance) caused both requests to insert duplicate leads and send duplicate thank-you emails. Even a naive `SELECT`-then-`INSERT` would still have a race condition under concurrency.

### Fix
- Added `server/migrations/006_unique_submission_id.sql` creating a partial unique index on `leads(submission_id) WHERE submission_id IS NOT NULL` (allowing multiple leads with `NULL` `submission_id` while enforcing uniqueness for all supplied IDs).
- Reordered `POST /api/leads` to insert **first** atomically using `ON CONFLICT(submission_id) WHERE submission_id IS NOT NULL DO NOTHING`.
  - When `result.changes === 0` (duplicate retry or concurrent race loser), the handler skips `mailer.send()` and returns `200 { id: existing.id, duplicate: true }`.
  - When `result.changes === 1` (the single winning insert), it sends the thank-you email and returns `201 { id }`.
- Hardened input type validation (`typeof name/email/message === 'string'`) and trimmed `leadEmail` before passing it to `mailer.send()`.
- In `web/src/EnquiryForm.jsx`, added a `submitting` flag to disable the Send button while a request is in flight (UX defense-in-depth alongside server-side idempotency).

### Trade-off note
Inserting before sending guarantees no duplicate emails or duplicate leads under concurrency (at-most-once email delivery). If `mailer.send()` itself fails transiently after insert, a retry with the same `submission_id` would not re-attempt delivery. For full at-least-once durability in a larger system, I would write the email job into a transactional outbox table inside the same DB transaction as the lead insert and process it asynchronously.

### Verification
- Test: `test/idempotency.test.js` sends concurrent (`Promise.all`) and sequential requests with the same `submission_id`, asserting 1 row in `leads` and 1 row in `outbox`, while also confirming submissions without `submission_id` still create separate leads.
- Before fix: failed (`leads` had `2` rows instead of `1`).
- After fix: both tests pass.

---

## Minor environment note
On Node.js v24 (Windows), the original `"test": "node --test test/"` script exited with `MODULE_NOT_FOUND` for the `test` directory. I updated it to `"test": "node --test \"test/*.test.js\""` in `package.json` so `npm test` runs reliably across platforms while keeping the README command unchanged.
