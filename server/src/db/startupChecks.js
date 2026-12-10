/**
 * startupChecks.js — Health and integrity validation on system startup.
 *
 * For system.db and every org database:
 * 1. Opens connection
 * 2. Applies any pending migrations
 * 3. Runs PRAGMA quick_check
 * 4. Runs PRAGMA foreign_key_check
 * 5. Returns a comprehensive integrity report
 */

'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { getSystemDb, configureDb, getDbDir } = require('./connection');
const { migrateSystemDb, migrateOrgDb } = require('./migrate');

const ORG_ID_REGEX = /^[A-Za-z0-9_-]+$/;

/**
 * Execute startup integrity checks across all databases.
 * @param {{ dbDir?: string }} options Optional custom db directory
 * @returns {Promise<{ success: boolean, system: Object, orgs: Array<Object>, summary: Object }>}
 */
async function runStartupChecks(options = {}) {
  const dbDir = options.dbDir ? path.resolve(options.dbDir) : getDbDir();
  const orgsDir = path.join(dbDir, 'orgs');

  const report = {
    success: true,
    system: null,
    orgs: [],
    summary: {
      totalOrgs: 0,
      healthyOrgs: 0,
      failedOrgs: 0,
    },
  };

  // ── 1. Check System DB ──────────────────────────────────────────────────────
  try {
    const sysDbPath = path.join(dbDir, 'system.db');
    let systemDb;
    if (options.dbDir) {
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
      systemDb = new Database(sysDbPath);
      configureDb(systemDb);
    } else {
      systemDb = getSystemDb();
    }

    const migrationResult = migrateSystemDb(systemDb);
    const quickCheckResult = systemDb.pragma('quick_check');
    const quickCheckStatus =
      Array.isArray(quickCheckResult) && quickCheckResult[0] && quickCheckResult[0].quick_check
        ? quickCheckResult[0].quick_check
        : String(quickCheckResult);

    const fkCheckResult = systemDb.pragma('foreign_key_check');
    const fkErrors = Array.isArray(fkCheckResult) ? fkCheckResult : [];

    const isHealthy = quickCheckStatus === 'ok' && fkErrors.length === 0;
    if (!isHealthy) {
      report.success = false;
    }

    report.system = {
      status: isHealthy ? 'ok' : 'error',
      userVersion: systemDb.pragma('user_version', { simple: true }),
      migrationsApplied: migrationResult.applied.length,
      quickCheck: quickCheckStatus,
      foreignKeyViolations: fkErrors.length,
      errors: isHealthy ? [] : [`quick_check: ${quickCheckStatus}`, `fk_violations: ${fkErrors.length}`],
    };

    if (options.dbDir && systemDb.open) {
      systemDb.close();
    }
  } catch (sysErr) {
    report.success = false;
    report.system = {
      status: 'error',
      errors: [sysErr.message],
    };
  }

  // ── 2. Check All Org Databases ──────────────────────────────────────────────
  if (fs.existsSync(orgsDir)) {
    const files = fs.readdirSync(orgsDir);
    const dbFiles = files.filter(
      (f) => f.endsWith('.db') && !f.endsWith('.db-wal') && !f.endsWith('.db-shm') && !f.endsWith('.bak')
    );

    report.summary.totalOrgs = dbFiles.length;

    for (const file of dbFiles) {
      const orgId = path.basename(file, '.db');
      const orgReport = {
        orgId,
        file,
        status: 'ok',
        userVersion: 0,
        migrationsApplied: 0,
        quickCheck: '',
        foreignKeyViolations: 0,
        errors: [],
      };

      if (!ORG_ID_REGEX.test(orgId)) {
        orgReport.status = 'error';
        orgReport.errors.push(`Invalid org database filename '${file}': does not match /^[A-Za-z0-9_-]+$/`);
        report.success = false;
        report.summary.failedOrgs++;
        report.orgs.push(orgReport);
        continue;
      }

      const filePath = path.join(orgsDir, file);
      let db = null;

      try {
        db = new Database(filePath);
        configureDb(db);

        const migrationResult = migrateOrgDb(db);
        orgReport.migrationsApplied = migrationResult.applied.length;
        orgReport.userVersion = db.pragma('user_version', { simple: true });

        const quickCheckResult = db.pragma('quick_check');
        const quickCheckStatus =
          Array.isArray(quickCheckResult) && quickCheckResult[0] && quickCheckResult[0].quick_check
            ? quickCheckResult[0].quick_check
            : String(quickCheckResult);
        orgReport.quickCheck = quickCheckStatus;

        const fkCheckResult = db.pragma('foreign_key_check');
        const fkErrors = Array.isArray(fkCheckResult) ? fkCheckResult : [];
        orgReport.foreignKeyViolations = fkErrors.length;

        if (quickCheckStatus !== 'ok' || fkErrors.length > 0) {
          orgReport.status = 'error';
          report.success = false;
          if (quickCheckStatus !== 'ok') {
            orgReport.errors.push(`PRAGMA quick_check failed: ${quickCheckStatus}`);
          }
          if (fkErrors.length > 0) {
            orgReport.errors.push(`PRAGMA foreign_key_check found ${fkErrors.length} violations`);
          }
          report.summary.failedOrgs++;
        } else {
          report.summary.healthyOrgs++;
        }
      } catch (err) {
        orgReport.status = 'error';
        orgReport.errors.push(err.message);
        report.success = false;
        report.summary.failedOrgs++;
      } finally {
        if (db && db.open) {
          try {
            db.close();
          } catch (e) {}
        }
      }

      report.orgs.push(orgReport);
    }
  }

  return report;
}

module.exports = {
  runStartupChecks,
};
