/**
 * db-foundation.test.js — Production SQLite Foundation Test Suite
 *
 * Verifies:
 *   1. Migrations are idempotent
 *   2. user_version is correct
 *   3. Foreign key violations are rejected
 *   4. Bad statuses are rejected by CHECK constraints
 *   5. Invalid orgIds are rejected by connection validator
 *   6. Startup checks flag a deliberately corrupted database file
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { getOrgDb, closeAll } = require('../src/db/connection');
const { migrateOrgDb, migrateSystemDb } = require('../src/db/migrate');
const { runStartupChecks } = require('../src/db/startupChecks');
const { createTempOrgDb, createTempSystemDb, BASE_TEMP_DIR } = require('./helpers/tempDb');

let totalTests = 0;
let passedTests = 0;

async function test(name, fn) {
  totalTests++;
  try {
    await fn();
    console.log(`  ✅ ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  ❌ ${name}:`, err.message);
    throw err;
  }
}

async function run() {
  console.log('\n======================================================');
  console.log('🧪 RUNNING SQLITE PRODUCTION FOUNDATION TESTS');
  console.log('======================================================\n');

  // ── 1. Migrations are idempotent ────────────────────────────
  await test('Migrations are idempotent (running twice produces no changes or errors)', async () => {
    const { db, cleanup } = createTempOrgDb('org_idempotent');
    try {
      const initialVersion = db.pragma('user_version', { simple: true });
      assert.strictEqual(initialVersion, 4);

      // Second migration pass
      const secondRun = migrateOrgDb(db);
      assert.strictEqual(secondRun.applied.length, 0);
      assert.strictEqual(secondRun.initialVersion, 4);
      assert.strictEqual(secondRun.finalVersion, 4);

      // Verify tables still intact + additive batch tables present
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t) => t.name);
      assert(tables.includes('products'));
      assert(tables.includes('documents'));
      assert(tables.includes('inventory_batches'));
      assert(tables.includes('batch_allocations'));
    } finally {
      cleanup();
    }

    const { db: sysDb, cleanup: sysCleanup } = createTempSystemDb();
    try {
      const secondSysRun = migrateSystemDb(sysDb);
      assert.strictEqual(secondSysRun.applied.length, 0);
      assert.strictEqual(sysDb.pragma('user_version', { simple: true }), 2);
    } finally {
      sysCleanup();
    }
  });

  // ── 2. user_version is correct ──────────────────────────────
  await test('PRAGMA user_version is correct after migration (equals 4 for org, 2 for system)', async () => {
    const { db, cleanup } = createTempOrgDb('org_version_test');
    try {
      const v = db.pragma('user_version', { simple: true });
      assert.strictEqual(v, 4, `Expected user_version 4, got ${v}`);
    } finally {
      cleanup();
    }

    const { db: sysDb, cleanup: sysCleanup } = createTempSystemDb();
    try {
      const v = sysDb.pragma('user_version', { simple: true });
      assert.strictEqual(v, 2, `Expected system user_version 2, got ${v}`);
    } finally {
      sysCleanup();
    }
  });

  // ── 3. Foreign key violation is rejected ────────────────────
  await test('Foreign key violation is rejected (document_items -> documents)', async () => {
    const { db, cleanup } = createTempOrgDb('org_fk_test');
    try {
      let threw = false;
      try {
        db.prepare(`
          INSERT INTO document_items (id, doc_id, product_name, qty, unit_price, line_total)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run('item-orphan', 'nonexistent-doc-id', 'Bolt M10', 5, 5000, 25000);
      } catch (err) {
        threw = true;
        assert(
          err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY' ||
          err.message.includes('FOREIGN KEY constraint failed'),
          `Expected foreign key error, got: ${err.message}`
        );
      }
      assert.strictEqual(threw, true, 'Expected foreign key insert to throw, but it succeeded.');
    } finally {
      cleanup();
    }
  });

  // ── 4. Bad status is rejected by CHECK ──────────────────────
  await test('Bad status is rejected by CHECK constraint (documents.status and documents.doc_type)', async () => {
    const { db, cleanup } = createTempOrgDb('org_check_test');
    try {
      // Test bad document status
      let threwStatus = false;
      try {
        db.prepare(`
          INSERT INTO documents (doc_id, doc_no, doc_type, customer_name, doc_date, status, total)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run('doc-1', 'INV-0001', 'INVOICE', 'Acme Ltd', '2026-10-25', 'INVALID_STATUS', 100000);
      } catch (err) {
        threwStatus = true;
        assert(
          err.code === 'SQLITE_CONSTRAINT_CHECK' ||
          err.message.includes('CHECK constraint failed'),
          `Expected CHECK constraint error for bad status, got: ${err.message}`
        );
      }
      assert.strictEqual(threwStatus, true, 'Expected bad status insert to fail CHECK constraint.');

      // Test bad doc_type
      let threwType = false;
      try {
        db.prepare(`
          INSERT INTO documents (doc_id, doc_no, doc_type, customer_name, doc_date, status, total)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run('doc-2', 'INV-0002', 'PURCHASE_ORDER', 'Acme Ltd', '2026-10-25', 'PENDING', 100000);
      } catch (err) {
        threwType = true;
        assert(
          err.code === 'SQLITE_CONSTRAINT_CHECK' ||
          err.message.includes('CHECK constraint failed'),
          `Expected CHECK constraint error for bad doc_type, got: ${err.message}`
        );
      }
      assert.strictEqual(threwType, true, 'Expected bad doc_type insert to fail CHECK constraint.');
    } finally {
      cleanup();
    }
  });

  // ── 5. Invalid orgId is rejected ────────────────────────────
  await test('Invalid orgId is rejected by getOrgDb (path traversal & illegal characters)', async () => {
    const invalidIds = [
      '../evil',
      '../../etc/passwd',
      'org$bad',
      'org space',
      'org/sub',
      'org\\slash',
      '',
      null,
      undefined,
      12345,
    ];

    for (const invalidId of invalidIds) {
      assert.throws(
        () => getOrgDb(invalidId),
        /must match \/\^\[A-Za-z0-9_-\]\+\$\//,
        `Expected rejection for invalid orgId: ${invalidId}`
      );
    }
  });

  // ── 6. Startup checks flag a deliberately corrupted file ────
  await test('Startup checks flag a deliberately corrupted org database file', async () => {
    const testDir = path.join(BASE_TEMP_DIR, `startup_test_${Date.now()}`);
    const orgsDir = path.join(testDir, 'orgs');
    fs.mkdirSync(orgsDir, { recursive: true });

    // 1. Create a healthy org DB
    const healthyPath = path.join(orgsDir, 'healthy_org.db');
    const healthyDb = new Database(healthyPath);
    migrateOrgDb(healthyDb);
    healthyDb.close();

    // 2. Create a corrupted file with invalid bytes
    const corruptPath = path.join(orgsDir, 'corrupt_org.db');
    fs.writeFileSync(corruptPath, Buffer.from('NOT_A_VALID_SQLITE_DATABASE_CORRUPT_BYTES_XYZ_1234567890'), 'utf8');

    try {
      const report = await runStartupChecks({ dbDir: testDir });
      assert.strictEqual(report.success, false, 'Expected startup checks report.success to be false');
      assert.strictEqual(report.summary.totalOrgs, 2);
      assert.strictEqual(report.summary.failedOrgs >= 1, true);

      const corruptReport = report.orgs.find((o) => o.orgId === 'corrupt_org');
      assert(corruptReport, 'Report missing entry for corrupt_org');
      assert.strictEqual(corruptReport.status, 'error');
      assert(corruptReport.errors.length > 0, 'Expected errors recorded for corrupted file');

      const healthyReport = report.orgs.find((o) => o.orgId === 'healthy_org');
      assert(healthyReport, 'Report missing entry for healthy_org');
      assert.strictEqual(healthyReport.status, 'ok');
    } finally {
      closeAll();
      try {
        if (fs.existsSync(testDir)) {
          fs.rmSync(testDir, { recursive: true, force: true });
        }
      } catch (e) {}
    }
  });

  console.log('\n======================================================');
  console.log(`🎉 ALL ${passedTests}/${totalTests} TESTS PASSED SUCCESSFULLY!`);
  console.log('======================================================\n');
}

run()
  .then(() => {
    closeAll();
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n❌ Test Suite Aborted with Error:', err);
    closeAll();
    process.exit(1);
  });
