/**
 * db.js — SQLite database connection singleton.
 *
 * Opens (or creates) billdesk.db using better-sqlite3 in WAL mode.
 * All services import this module to share one connection.
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const os = require('os');

const DB_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'billdesk-data')
  : path.resolve(__dirname, '../../data');
const DB_PATH = process.env.SQLITE_PATH || path.join(DB_DIR, 'billdesk.db');

// Ensure data directory exists
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new Database(DB_PATH, {
  verbose: process.env.NODE_ENV === 'development' ? undefined : undefined,
});

// WAL mode: better concurrent read/write performance
db.pragma('journal_mode = WAL');

// Enforce foreign key constraints
db.pragma('foreign_keys = ON');

// Bootstrap schema if connecting to a fresh database (e.g. /tmp on Vercel)
const hasOrgsTable = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='organizations'")
  .get();
if (!hasOrgsTable) {
  const schemaPath = path.join(__dirname, 'schema.sql');
  if (fs.existsSync(schemaPath)) {
    db.exec(fs.readFileSync(schemaPath, 'utf8'));
  }
}

console.log(`[SQLite] Connected to: ${DB_PATH}`);

module.exports = db;
