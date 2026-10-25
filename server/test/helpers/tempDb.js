/**
 * tempDb.js — Test helper that builds a migrated SQLite database in a temporary directory.
 *
 * Provides:
 *   - createTempOrgDb(orgId?): builds a fully migrated org database with STRICT tables
 *   - createTempSystemDb(): builds a fully migrated system database
 */

'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { configureDb } = require('../../src/db/connection');
const { migrateOrgDb, migrateSystemDb } = require('../../src/db/migrate');

const BASE_TEMP_DIR = path.resolve(__dirname, '../.tmp-test-dbs');

/**
 * Creates an isolated, fully migrated org database for testing.
 * @param {string} [orgId='test_org'] Organization identifier
 * @returns {{ db: Database.Database, orgId: string, dbPath: string, tempDir: string, cleanup: Function }}
 */
function createTempOrgDb(orgId = 'test_org') {
  if (!fs.existsSync(BASE_TEMP_DIR)) {
    fs.mkdirSync(BASE_TEMP_DIR, { recursive: true });
  }

  const uniqueId = `org_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const tempDir = path.join(BASE_TEMP_DIR, uniqueId);
  const orgsDir = path.join(tempDir, 'orgs');
  fs.mkdirSync(orgsDir, { recursive: true });

  const dbPath = path.join(orgsDir, `${orgId}.db`);
  const db = new Database(dbPath);
  configureDb(db);

  // Apply migrations to initial version
  migrateOrgDb(db);

  const cleanup = () => {
    try {
      if (db.open) {
        db.close();
      }
    } catch (e) {}

    try {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    } catch (e) {}
  };

  return {
    db,
    orgId,
    dbPath,
    tempDir,
    cleanup,
  };
}

/**
 * Creates an isolated, fully migrated system database for testing.
 * @returns {{ db: Database.Database, dbPath: string, tempDir: string, cleanup: Function }}
 */
function createTempSystemDb() {
  if (!fs.existsSync(BASE_TEMP_DIR)) {
    fs.mkdirSync(BASE_TEMP_DIR, { recursive: true });
  }

  const uniqueId = `sys_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const tempDir = path.join(BASE_TEMP_DIR, uniqueId);
  fs.mkdirSync(tempDir, { recursive: true });

  const dbPath = path.join(tempDir, 'system.db');
  const db = new Database(dbPath);
  configureDb(db);

  migrateSystemDb(db);

  const cleanup = () => {
    try {
      if (db.open) {
        db.close();
      }
    } catch (e) {}

    try {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    } catch (e) {}
  };

  return {
    db,
    dbPath,
    tempDir,
    cleanup,
  };
}

module.exports = {
  createTempOrgDb,
  createTempSystemDb,
  BASE_TEMP_DIR,
};
