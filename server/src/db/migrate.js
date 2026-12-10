/**
 * migrate.js — Forward-only numbered migration runner for SQLite.
 *
 * Tracks migrations via PRAGMA user_version.
 * Runs each migration in its own transaction.
 * Writes a backup using VACUUM INTO before applying pending migrations to an existing database file.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ORG_MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations/org');
const SYSTEM_MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations/system');

/**
 * Read and sort numbered .sql migration files from a directory.
 */
function getMigrationFiles(migrationsDir) {
  if (!fs.existsSync(migrationsDir)) return [];
  return fs.readdirSync(migrationsDir)
    .filter((f) => /^\d+.*\.sql$/.test(f))
    .map((file) => {
      const match = file.match(/^(\d+)/);
      const version = parseInt(match[1], 10);
      return { file, version, fullPath: path.join(migrationsDir, file) };
    })
    .sort((a, b) => a.version - b.version);
}

/**
 * Apply pending migrations to a SQLite database.
 * @param {Database.Database} db Database instance
 * @param {string} migrationsDir Directory containing numbered .sql files
 * @returns {{ applied: Array<{ file: string, version: number }>, initialVersion: number, finalVersion: number }}
 */
function migrateDb(db, migrationsDir) {
  const currentVersion = db.pragma('user_version', { simple: true });
  const allMigrations = getMigrationFiles(migrationsDir);
  const pending = allMigrations.filter((m) => m.version > currentVersion);

  if (pending.length === 0) {
    return { applied: [], initialVersion: currentVersion, finalVersion: currentVersion };
  }

  // If applying pending migrations to an existing database file on disk, write a backup first
  if (
    typeof db.name === 'string' &&
    db.name !== '' &&
    db.name !== ':memory:' &&
    fs.existsSync(db.name)
  ) {
    try {
      const stats = fs.statSync(db.name);
      if (stats.size > 0) {
        const backupDir = path.join(path.dirname(db.name), 'backups');
        if (!fs.existsSync(backupDir)) {
          fs.mkdirSync(backupDir, { recursive: true });
        }
        const timestamp = Date.now();
        const rand = Math.random().toString(36).substring(2, 7);
        const backupPath = path.join(
          backupDir,
          `${path.basename(db.name, '.db')}.v${currentVersion}.${timestamp}_${rand}.bak`
        );
        db.prepare('VACUUM INTO ?').run(backupPath);
      }
    } catch (backupErr) {
      console.warn(`[Migration Backup Notice]: Could not create VACUUM backup for ${db.name}:`, backupErr.message);
    }
  }

  const applied = [];

  for (const migration of pending) {
    const sql = fs.readFileSync(migration.fullPath, 'utf8');

    const applyMigration = db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${migration.version}`);
    });

    applyMigration();
    applied.push({ file: migration.file, version: migration.version });
  }

  const finalVersion = db.pragma('user_version', { simple: true });
  return { applied, initialVersion: currentVersion, finalVersion };
}

/**
 * Run migrations on an organization database.
 */
function migrateOrgDb(db, customDir) {
  return migrateDb(db, customDir || ORG_MIGRATIONS_DIR);
}

/**
 * Run migrations on the system database.
 */
function migrateSystemDb(db, customDir) {
  return migrateDb(db, customDir || SYSTEM_MIGRATIONS_DIR);
}

module.exports = {
  migrateDb,
  migrateOrgDb,
  migrateSystemDb,
  getMigrationFiles,
  ORG_MIGRATIONS_DIR,
  SYSTEM_MIGRATIONS_DIR,
};
