'use strict';

const crypto = require('crypto');
const emailService = require('./emailService');

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const VERIFY_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
const RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const MAX_ATTEMPTS = 5;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// In-memory store keyed by normalized email
const otpStore = new Map();

// Secret used for HMAC-signing one-time email verification tokens
const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
function getSigningSecret() {
  return (
    process.env.OTP_SECRET ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    FALLBACK_SECRET
  );
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function hashOtp(otp, salt) {
  return crypto.createHash('sha256').update(`${salt}:${otp}`).digest('hex');
}

function safeEqualHex(a, b) {
  const bufA = Buffer.from(String(a || ''), 'hex');
  const bufB = Buffer.from(String(b || ''), 'hex');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signPayload(payloadObj) {
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySignedPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch (_e) {
    return null;
  }
}

function signPurposeToken(email, tokenType) {
  return signPayload({
    type: tokenType,
    email: normalizeEmail(email),
    exp: Date.now() + VERIFY_TOKEN_TTL_MS,
    nonce: crypto.randomBytes(12).toString('hex'),
  });
}

function validatePurposeToken(email, token, expectedType) {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) return false;
  const payload = verifySignedPayload(token);
  if (!payload || payload.email !== cleanEmail) return false;
  if (expectedType && payload.type !== expectedType) return false;
  if (typeof payload.exp !== 'number' || Date.now() > payload.exp) return false;
  return true;
}

function validateVerificationToken(email, token) {
  return validatePurposeToken(email, token, 'email_verified');
}

function validateResetToken(email, token) {
  return validatePurposeToken(email, token, 'password_reset');
}

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

async function sendOtpForPurpose(email, purpose = 'signup') {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
    throw badRequest('Please enter a valid email address.');
  }

  const storeKey = `${purpose}:${cleanEmail}`;
  const now = Date.now();
  const existing = otpStore.get(storeKey);
  if (existing && now - existing.sentAt < RESEND_COOLDOWN_MS && process.env.NODE_ENV === 'production') {
    const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.sentAt)) / 1000);
    const err = badRequest(`Please wait ${waitSec}s before requesting another OTP.`);
    err.statusCode = 429;
    throw err;
  }

  const otp = String(crypto.randomInt(100000, 999999));
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashOtp(otp, salt);
  const expiresAt = now + OTP_TTL_MS;

  otpStore.set(storeKey, {
    salt,
    hash,
    expiresAt,
    sentAt: now,
    attempts: 0,
  });

  const emailResult = await emailService.sendOtpEmail(cleanEmail, otp, { purpose });

  if (process.env.NODE_ENV === 'production' && !emailResult.delivered) {
    otpStore.delete(storeKey);
    const err = new Error(
      emailResult.error ||
        'Email verification service is not configured or failed to deliver OTP. Check RESEND_API_KEY and RESEND_FROM.'
    );
    err.statusCode = 503;
    throw err;
  }

  const challengeToken = signPayload({
    type: 'otp_challenge',
    purpose,
    email: cleanEmail,
    salt,
    hash,
    exp: expiresAt,
  });

  const response = {
    success: true,
    message: emailResult.delivered
      ? `${purpose === 'reset' ? 'Password reset' : 'Verification'} OTP sent to ${cleanEmail}.`
      : `${purpose === 'reset' ? 'Password reset' : 'Verification'} OTP generated for ${cleanEmail}.`,
    delivered: Boolean(emailResult.delivered),
    previewMode: Boolean(emailResult.previewMode),
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    challengeToken,
  };

  if (process.env.NODE_ENV !== 'production' && emailResult.previewMode) {
    response._devOtp = otp;
  }

  return response;
}

function verifyOtpForPurpose(email, otp, challengeToken = null, purpose = 'signup') {
  const cleanEmail = normalizeEmail(email);
  const cleanOtp = String(otp || '').replace(/\D/g, '').trim();

  if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
    throw badRequest('Please enter a valid email address.');
  }
  if (cleanOtp.length !== 6) {
    throw badRequest('Please enter the 6-digit OTP.');
  }

  const storeKey = `${purpose}:${cleanEmail}`;
  let record = otpStore.get(storeKey);

  // Serverless fallback: verify against signed challengeToken when in-memory store is on another instance
  if (!record && challengeToken) {
    const challenge = verifySignedPayload(challengeToken);
    if (
      !challenge ||
      challenge.type !== 'otp_challenge' ||
      (challenge.purpose || 'signup') !== purpose ||
      challenge.email !== cleanEmail
    ) {
      throw badRequest('Invalid OTP session. Please request a new OTP.');
    }
    if (typeof challenge.exp !== 'number' || Date.now() > challenge.exp) {
      throw badRequest('OTP has expired. Please request a new OTP.');
    }
    record = {
      salt: challenge.salt,
      hash: challenge.hash,
      expiresAt: challenge.exp,
      attempts: 0,
      stateless: true,
    };
  }

  if (!record) {
    throw badRequest('No active OTP found for this email. Please request a new OTP.');
  }
  if (Date.now() > record.expiresAt) {
    otpStore.delete(storeKey);
    throw badRequest('OTP has expired. Please request a new OTP.');
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    otpStore.delete(storeKey);
    throw badRequest('Too many failed attempts. Please request a new OTP.');
  }

  const candidateHash = hashOtp(cleanOtp, record.salt);
  if (!safeEqualHex(candidateHash, record.hash)) {
    if (!record.stateless) {
      record.attempts += 1;
      const remaining = MAX_ATTEMPTS - record.attempts;
      if (remaining <= 0) {
        otpStore.delete(storeKey);
        throw badRequest('Too many failed attempts. Please request a new OTP.');
      }
      throw badRequest(`Invalid OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`);
    }
    throw badRequest('Invalid OTP. Please check the code and try again.');
  }

  otpStore.delete(storeKey);
  if (purpose === 'reset') {
    const resetToken = signPurposeToken(cleanEmail, 'password_reset');
    return {
      success: true,
      message: 'OTP verified. You can now set a new password.',
      email: cleanEmail,
      resetToken,
    };
  }

  const verificationToken = signPurposeToken(cleanEmail, 'email_verified');
  return {
    success: true,
    message: 'Email verified successfully.',
    email: cleanEmail,
    verificationToken,
  };
}

async function sendSignupOtp(email) {
  return sendOtpForPurpose(email, 'signup');
}

function verifySignupOtp(email, otp, challengeToken = null) {
  return verifyOtpForPurpose(email, otp, challengeToken, 'signup');
}

async function sendResetOtp(email) {
  return sendOtpForPurpose(email, 'reset');
}

function verifyResetOtp(email, otp, challengeToken = null) {
  return verifyOtpForPurpose(email, otp, challengeToken, 'reset');
}

module.exports = {
  sendSignupOtp,
  verifySignupOtp,
  validateVerificationToken,
  sendResetOtp,
  verifyResetOtp,
  validateResetToken,
};
