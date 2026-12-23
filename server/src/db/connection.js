/**
 * connection.js — Multi-tenant SQLite connection pool & handle manager.
 *
 * Provides:
 *   - getOrgDb(orgId): returns handle to server/data/orgs/<orgId>.db (via LRU cache)
 *   - getSystemDb(): returns handle to server/data/system.db
 *   - closeAll(): gracefully closes all open database connections
 */

'use strict';

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const os = require('os');

const ORG_ID_REGEX = /^[A-Za-z0-9_-]+$/;

function getDbDir() {
  if (process.env.DB_DIR) {
    return path.resolve(process.env.DB_DIR);
  }
  if (process.env.VERCEL) {
    return path.join(os.tmpdir(), 'billdesk-data');
  }
  return path.resolve(__dirname, '../../data');
}

class LruMap {
  constructor(maxSize = 50) {
    this.maxSize = maxSize;
    this.map = new Map();
  }

  get(key) {
    if (!this.map.has(key)) return undefined;
    const value = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key, value) {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxSize) {
      const oldestKey = this.map.keys().next().value;
      const oldestDb = this.map.get(oldestKey);
      try {
        if (oldestDb && oldestDb.open) {
          oldestDb.close();
        }
      } catch (err) {
        console.warn(`[SQLite LRU Warning]: Could not close evicted handle for ${oldestKey}:`, err.message);
      }
      this.map.delete(oldestKey);
    }
    this.map.set(key, value);
  }

  has(key) {
    return this.map.has(key);
  }

  delete(key) {
    return this.map.delete(key);
  }

  clear() {
    this.map.clear();
  }

  values() {
    return this.map.values();
  }

  size() {
    return this.map.size;
  }
}

const orgLruCache = new LruMap(50);
let systemDbInstance = null;

function configureDb(db) {
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
  return db;
}

/**
 * Open (or return cached) handle to an organization database.
 * @param {string} orgId Alphanumeric org identifier matching /^[A-Za-z0-9_-]+$/
 * @returns {Database.Database} SQLite database instance
 */
function getOrgDb(orgId) {
  if (!orgId || typeof orgId !== 'string' || !ORG_ID_REGEX.test(orgId)) {
    throw new Error(`Invalid orgId '${orgId}': must match /^[A-Za-z0-9_-]+$/`);
  }

  const cached = orgLruCache.get(orgId);
  if (cached && cached.open) {
    return cached;
  }

  const dbDir = getDbDir();
  const orgsDir = path.join(dbDir, 'orgs');
  if (!fs.existsSync(orgsDir)) {
    fs.mkdirSync(orgsDir, { recursive: true });
  }

  const dbPath = path.join(orgsDir, `${orgId}.db`);
  const isNew = !fs.existsSync(dbPath);
  const db = new Database(dbPath);
  configureDb(db);

  if (isNew || db.pragma('user_version', { simple: true }) === 0) {
    try {
      const { migrateOrgDb } = require('./migrate');
      migrateOrgDb(db);
    } catch (migErr) {
      console.warn(`[getOrgDb] Auto-migration error for ${orgId}:`, migErr.message);
    }
  }

  orgLruCache.set(orgId, db);
  return db;
}

/**
 * Open (or return cached) handle to the system database.
 * @returns {Database.Database} SQLite database instance
 */
function getSystemDb() {
  if (systemDbInstance && systemDbInstance.open) {
    return systemDbInstance;
  }

  const dbDir = getDbDir();
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const dbPath = path.join(dbDir, 'system.db');
  systemDbInstance = new Database(dbPath);
  configureDb(systemDbInstance);
  return systemDbInstance;
}

/**
 * Close all cached database handles.
 */
function closeAll() {
  if (systemDbInstance) {
    try {
      if (systemDbInstance.open) {
        systemDbInstance.close();
      }
    } catch (err) {
      console.warn('[SQLite Connection Warning]: Error closing systemDb:', err.message);
    }
    systemDbInstance = null;
  }

  for (const db of orgLruCache.values()) {
    try {
      if (db && db.open) {
        db.close();
      }
    } catch (err) {
      console.warn('[SQLite Connection Warning]: Error closing orgDb:', err.message);
    }
  }
  orgLruCache.clear();
}

module.exports = {
  getOrgDb,
  getSystemDb,
  closeAll,
  configureDb,
  getDbDir,
};
