# BillDesk — SQLite Migration Plan

> **Branch:** `feat/sqlite-migration`  
> **Strategy:** Incremental, phase-by-phase. Each phase is independently reviewable and safe to pause.  
> **Rollback:** `git checkout master` restores Google Sheets mode at any point.

---

## Why Migrate from Google Sheets to SQLite?

| Pain Point (Google Sheets) | SQLite Benefit |
|---|---|
| Rate limits (100 reads/100s) — requires 5s cache | No rate limits — direct file reads |
| Write queue mutex needed to prevent race conditions | SQLite handles concurrent writes natively with WAL mode |
| Requires Google Cloud project, service account, shared spreadsheet | Zero external dependencies — single `.db` file |
| Complex dual-mode abstraction (`sheetService.js`) | Single unified data layer |
| Org spreadsheet provisioning takes 10–30s on approval | Instant: one `CREATE TABLE` per org |
| Cannot run without internet | Fully offline |
| `organizations.json` is a separate flat file (inconsistent) | All data in one SQLite database |

---

## Architecture After Migration

```
Before:                          After:
────────────────────────         ────────────────────────
sheetService.js (facade)         db.js (SQLite adapter)
    |── sheets.js (live)             uses better-sqlite3
    └── mockData.js (test)           single billdesk.db file

orgService.js ──> organizations.json   orgService.js ──> SQLite (organizations table)
```

---

## Phases Overview

| Phase | What | Files Changed | Risk |
|---|---|---|---|
| 1 | Install better-sqlite3, create db.js | package.json, new db.js | Low |
| 2 | Define SQLite schema + seed data | new schema.sql, new seed.js | Low |
| 3 | Replace sheetService.js dual-mode layer | sheetService.js | Medium |
| 4 | Migrate orgService.js from JSON to SQLite | orgService.js | Medium |
| 5 | Update statusController, cleanup, acceptance tests | statusController.js | Low |

---

## Phase 1 — Install Dependency and Create DB Adapter

### What changes
- Install `better-sqlite3` (synchronous SQLite driver — ideal for Express)
- Create `server/src/db.js` — the single database connection module

### Files
```
server/package.json            + "better-sqlite3": "^9.x"
server/src/db.js               NEW — opens/creates billdesk.db, exports db instance
```

### Implementation detail

```js
// server/src/db.js
const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.SQLITE_PATH || path.resolve(__dirname, '../../data/billdesk.db');
const db = new Database(DB_PATH, { verbose: process.env.NODE_ENV === 'development' ? console.log : null });

// Enable WAL mode for better concurrent read/write performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

module.exports = db;
```

### Acceptance checks (Phase 1)
- [ ] `npm --prefix server install` succeeds
- [ ] `node -e "require('./server/src/db')"` exits 0 and creates `server/data/billdesk.db`

---

## Phase 2 — SQLite Schema and Seed Data

### What changes
- Create `server/src/schema.sql` — all table definitions
- Create `server/src/migrate.js` — CLI script to run schema + optional seed

### Schema (maps 1:1 from TAB_SCHEMAS in sheetService.js)

```sql
-- server/src/schema.sql

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS products (
  product_id  TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  unit        TEXT NOT NULL DEFAULT 'pcs',
  price       REAL NOT NULL DEFAULT 0,
  stock_qty   REAL NOT NULL DEFAULT 0,
  min_stock   REAL NOT NULL DEFAULT 0,
  description TEXT DEFAULT '',
  hsn_code    TEXT DEFAULT '',
  gst_rate    REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS customers (
  customer_id      TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  phone            TEXT DEFAULT '',
  email            TEXT DEFAULT '',
  address          TEXT DEFAULT '',
  gstin            TEXT DEFAULT '',
  billing_address  TEXT DEFAULT '',
  shipping_address TEXT DEFAULT '',
  state            TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS documents (
  doc_id           TEXT PRIMARY KEY,
  doc_no           TEXT NOT NULL UNIQUE,
  doc_type         TEXT NOT NULL CHECK(doc_type IN ('INVOICE','ESTIMATE','MEMO')),
  customer_name    TEXT NOT NULL,
  doc_date         TEXT NOT NULL,
  tax_pct          REAL NOT NULL DEFAULT 0,
  discount_pct     REAL NOT NULL DEFAULT 0,
  status           TEXT NOT NULL DEFAULT 'PENDING',
  total            REAL NOT NULL DEFAULT 0,
  customer_id      TEXT DEFAULT '',
  customer_gstin   TEXT DEFAULT '',
  billing_address  TEXT DEFAULT '',
  shipping_address TEXT DEFAULT '',
  place_of_supply  TEXT DEFAULT '',
  terms            TEXT DEFAULT '',
  due_date         TEXT DEFAULT '',
  tax_type         TEXT DEFAULT 'INTRA_STATE',
  cgst             REAL DEFAULT 0,
  sgst             REAL DEFAULT 0,
  igst             REAL DEFAULT 0,
  balance_due      REAL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS document_items (
  id           TEXT PRIMARY KEY,
  doc_id       TEXT NOT NULL REFERENCES documents(doc_id),
  product_id   TEXT DEFAULT '',
  product_name TEXT DEFAULT '',
  qty          REAL NOT NULL DEFAULT 0,
  unit_price   REAL NOT NULL DEFAULT 0,
  line_total   REAL NOT NULL DEFAULT 0,
  description  TEXT DEFAULT '',
  hsn_code     TEXT DEFAULT '',
  gst_rate     REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id         TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  doc_id     TEXT DEFAULT '',
  qty_change REAL NOT NULL DEFAULT 0,
  reason     TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sequences (
  doc_type TEXT PRIMARY KEY,
  next_no  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS organizations (
  org_id               TEXT PRIMARY KEY,
  org_name             TEXT NOT NULL,
  username             TEXT DEFAULT '',
  contact_name         TEXT DEFAULT '',
  email                TEXT NOT NULL UNIQUE,
  phone                TEXT DEFAULT '',
  logo                 TEXT DEFAULT '',
  address              TEXT DEFAULT '',
  gstin                TEXT DEFAULT '',
  status               TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
  approval_token       TEXT DEFAULT '',
  created_at           TEXT NOT NULL,
  approved_at          TEXT DEFAULT '',
  rejected_at          TEXT DEFAULT '',
  rejection_reason     TEXT DEFAULT '',
  spreadsheet_id       TEXT DEFAULT '',
  user_id              TEXT DEFAULT '',
  phone_alias          TEXT DEFAULT '',
  password_hash        TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  current_session_token TEXT DEFAULT '',
  password_changed_at  TEXT DEFAULT ''
);
```

### migrate.js CLI
```js
// server/src/migrate.js
const db = require('./db');
const fs = require('fs');
const path = require('path');

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);
console.log('✅ SQLite schema applied.');

// Optional seed from existing mockData for dev/demo
if (process.argv.includes('--seed')) {
  const { INITIAL_DATA } = require('./services/mockData');
  // insert seed products, customers, documents, sequences...
  console.log('✅ Seed data inserted.');
}
```

### Acceptance checks (Phase 2)
- [ ] `node server/src/migrate.js` exits 0
- [ ] `node server/src/migrate.js --seed` exits 0 and inserts seed rows
- [ ] SQLite DB contains all 8 tables (verify with `sqlite3 server/data/billdesk.db ".tables"`)

---

## Phase 3 — Replace sheetService.js with SQLite Adapter

### What changes
This is the core swap. `sheetService.js` currently has two modes (Live Sheets / In-Memory). We replace it with a single SQLite implementation using the same interface so **zero controller or service code changes are needed**.

### Files
```
server/src/services/sheetService.js    REWRITE (same exported function signatures)
server/src/config/googleSheets.js      Keep as-is (still used by sheetProvisioner for org onboarding)
server/src/services/sheets.js          Keep as-is (still used if Google Sheets mode needed)
```

### New sheetService.js public API (unchanged signatures)

```js
// Same exports as before — controllers/services don't need to change
module.exports = {
  isConfigured,    // now returns true always (SQLite is always available)
  TAB_SCHEMAS,     // kept for reference
  readTab,         // now: SELECT * FROM <tabName>
  appendRow,       // now: INSERT INTO <tabName>
  appendRows,      // now: batch INSERT
  updateRow,       // now: UPDATE <tabName> SET ... WHERE <pk> = ?
};
```

### Key implementation notes
- `readTab(tabName)` → `db.prepare('SELECT * FROM ' + tabName).all()`
- `appendRow(tabName, obj)` → dynamic `INSERT OR REPLACE INTO ...` built from obj keys
- `updateRow(tabName, rowIndex, obj)` → use primary key mapping (same as current `primaryKeys` map)
- `isConfigured()` → always returns `true` (no dual-mode needed)
- Remove all `memoryStore` logic and `mockData.js` dependency from this file

### Acceptance checks (Phase 3)
- [ ] `npm run server` starts without errors, banner shows mode correctly
- [ ] `GET /api/status` returns 200
- [ ] `GET /api/products` returns products array
- [ ] `POST /api/products` creates a product and it persists on server restart
- [ ] `GET /api/documents` returns documents array

---

## Phase 4 — Migrate orgService.js from JSON File to SQLite

### What changes
`orgService.js` currently reads/writes `server/data/organizations.json`. We replace with SQLite `organizations` table (already defined in schema).

### Files
```
server/src/services/orgService.js     REWRITE (same exported function signatures)
server/data/organizations.json        Keep for one-time import, then deprecated
```

### Migration of existing orgs
On first startup after migration, if `organizations.json` exists, import rows into SQLite:

```js
// One-time migration in orgService.js init block
function migrateFromJson() {
  if (!fs.existsSync(DATA_FILE)) return;
  const orgs = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  for (const org of orgs) {
    const exists = db.prepare('SELECT org_id FROM organizations WHERE org_id = ?').get(org.orgId);
    if (!exists) {
      insertOrg(org); // map camelCase -> snake_case columns
    }
  }
  fs.renameSync(DATA_FILE, DATA_FILE + '.migrated'); // archive, don't delete
}
```

### Acceptance checks (Phase 4)
- [ ] Existing orgs from `organizations.json` are visible after restart
- [ ] `POST /api/auth/signup` creates org in SQLite
- [ ] `POST /api/auth/login` succeeds with existing credentials
- [ ] `POST /api/auth/change-password` updates password in SQLite
- [ ] `GET /api/auth/organizations` returns all orgs

---

## Phase 5 — Cleanup and Final Acceptance

### What changes
```
server/src/controllers/statusController.js   Update mode string (remove Google Sheets refs)
server/src/services/mockData.js              Keep for seed only, remove from sheetService import
server/src/services/sheetService.js          Remove any remaining memoryStore references
```

### New status response
```json
{
  "mode": "SQLite",
  "db_path": "server/data/billdesk.db",
  "configured": true
}
```

### Final acceptance checklist
- [ ] `npm run dev` — both server and client start cleanly
- [ ] Full document create flow: create product → create customer (auto) → create invoice → check stock deducted
- [ ] Mark invoice as PAID → balance_due = 0
- [ ] Create estimate → convert to invoice → estimate marked CONVERTED
- [ ] Register new org → approve → login with admin123 → force password change → access granted
- [ ] All data persists across server restarts
- [ ] `git diff master` shows only the migration changes (no accidental regressions)

---

## Rollback Plan

At any phase, run:
```bash
git checkout master
npm --prefix server install
npm run dev
```
This instantly restores the full Google Sheets / in-memory dual-mode system.

---

## Files Changed Summary

| File | Action |
|---|---|
| `server/package.json` | Add `better-sqlite3` dependency |
| `server/src/db.js` | **NEW** — SQLite connection module |
| `server/src/schema.sql` | **NEW** — All 8 table definitions |
| `server/src/migrate.js` | **NEW** — CLI migration + seed script |
| `server/src/services/sheetService.js` | **REWRITE** — same API, SQLite backend |
| `server/src/services/orgService.js` | **REWRITE** — same API, SQLite backend |
| `server/src/controllers/statusController.js` | Minor update — mode string |

**Files NOT changed:** All controllers, routes, documentService, productService, customerService, emailService, sheetProvisioner, client code.

---

> **Ready to proceed?** Click **Proceed** to execute Phase 1. You can pause after each phase to review.
