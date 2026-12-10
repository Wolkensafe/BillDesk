'use strict';

const crypto = require('crypto');

const LEGACY_SALT = 'billdesk_salt_2026';

/**
 * Hash a password using crypto.scryptSync with a random 16-byte per-user salt.
 * Format: scrypt$<saltHex>$<derivedKeyHex>
 */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Constant-time password verification supporting both scrypt$ hashes
 * and legacy static-salted SHA-256 hashes (for transparent migration).
 */
function verifyPassword(password, storedHash) {
  if (!password || !storedHash) return false;

  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  // Legacy SHA-256 fallback for existing database rows
  const legacyHex = crypto.createHash('sha256').update(String(password) + LEGACY_SALT).digest('hex');
  const a = Buffer.from(legacyHex, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Returns true if the stored hash uses the legacy format and should be upgraded.
 */
function needsRehash(storedHash) {
  return Boolean(storedHash && !storedHash.startsWith('scrypt$'));
}

module.exports = {
  hashPassword,
  verifyPassword,
  needsRehash,
};
