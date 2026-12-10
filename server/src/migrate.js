/**
 * migrate.js — Apply SQLite schema.
 *
 * Usage:
 *   node server/src/migrate.js            # apply schema
 */

'use strict';

const path = require('path');
const fs   = require('fs');
const db   = require('./db');

// ── 1. Apply Schema ───────────────────────────────────────────────────────────
const schemaPath = path.join(__dirname, 'schema.sql');
const schema = fs.readFileSync(schemaPath, 'utf8');
db.exec(schema);
console.log('✅ SQLite schema applied.');
