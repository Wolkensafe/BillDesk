'use strict';

const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { Resend } = require('resend');
require('dotenv').config();

let resendClient = null;
let smtpTransporter = null;

const MAX_RETRIES = 2;

function getResendClient() {
  if (resendClient) return resendClient;
  const apiKey = process.env.RESEND_API_KEY;
  if (apiKey && apiKey.trim()) {
    resendClient = new Resend(apiKey.trim());
  }
  return resendClient;
}

function getSmtpTransporter() {
  if (smtpTransporter) return smtpTransporter;

  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (user && pass) {
    smtpTransporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
  }

  return smtpTransporter;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(statusCode) {
  return statusCode === 429 || (statusCode >= 500 && statusCode < 600);
}

/**
 * Send email via Resend with idempotency key and backoff retries for 429 / 5xx / network errors.
 */
async function sendWithResend({ to, subject, html, text, idempotencyKey }) {
  const client = getResendClient();
  if (!client) return null;

  const from =
    process.env.RESEND_FROM ||
    process.env.EMAIL_FROM ||
    'BillDesk <no-reply@wolkensafe.com>';

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    try {
      const result = await client.emails.send(
        { from, to, subject, html, text },
        idempotencyKey ? { idempotencyKey } : undefined
      );

      if (!result?.error) {
        return {
          success: true,
          provider: 'resend',
          messageId: result?.data?.id || null,
          delivered: true,
        };
      }

      const status = result.error.statusCode;
      if (!isRetryableStatus(status) || attempt === MAX_RETRIES) {
        return {
          success: true,
          provider: 'resend',
          delivered: false,
          error: result.error.message || 'Resend delivery failed',
          previewMode: true,
        };
      }

      const retryAfterSec = parseInt(result.headers?.['retry-after'] || '0', 10);
      const delayMs = retryAfterSec > 0 ? retryAfterSec * 1000 : 500 * Math.pow(2, attempt);
      await sleep(delayMs);
    } catch (err) {
      if (attempt === MAX_RETRIES) {
        return {
          success: true,
          provider: 'resend',
          delivered: false,
          error: err.message || 'Resend network error',
          previewMode: true,
        };
      }
      await sleep(500 * Math.pow(2, attempt));
    }
  }

  return { success: true, provider: 'resend', delivered: false, previewMode: true };
}

/**
 * Send a 6-digit email verification OTP (signup or password reset)
 */
async function sendOtpEmail(toEmail, otp, { purpose = 'signup' } = {}) {
  const isReset = purpose === 'reset';
  const subject = isReset
    ? `${otp} is your BillDesk password reset code`
    : `${otp} is your BillDesk verification code`;
  const heading = isReset ? 'Reset your password' : 'Verify your email address';
  const intro = isReset
    ? 'Use the one-time password below to reset your BillDesk account password:'
    : 'Use the one-time password below to complete your BillDesk account registration:';
  const text = `Your BillDesk ${isReset ? 'password reset' : 'email verification'} code is: ${otp}\n\nThis code expires in 10 minutes. If you did not request this, please ignore this email.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff; color: #1e293b;">
      <h2 style="margin: 0 0 8px 0; font-size: 20px; color: #0f172a;">${heading}</h2>
      <p style="margin: 0 0 20px 0; font-size: 14px; color: #475569;">
        ${intro}
      </p>
      <div style="background: #f1f5f9; border-radius: 8px; padding: 18px; text-align: center; margin-bottom: 20px;">
        <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 0.25em; color: #1d4ed8;">${otp}</span>
      </div>
      <p style="margin: 0; font-size: 13px; color: #64748b;">
        This code expires in <strong>10 minutes</strong>. Do not share it with anyone.
      </p>
    </div>
  `;

  const idempotencyKey = `otp-${crypto
    .createHash('sha256')
    .update(`${toEmail}:${otp}:${Date.now()}`)
    .digest('hex')
    .slice(0, 24)}`;

  return deliverEmail({
    to: toEmail,
    subject,
    html,
    text,
    idempotencyKey,
    otpPreview: process.env.NODE_ENV !== 'production' ? otp : undefined,
  });
}

/**
 * Deliver email via Resend (primary), SMTP (fallback), or console preview.
 */
async function deliverEmail({ to, subject, html, text, idempotencyKey, otpPreview }) {
  console.log(`\n======================================================`);
  console.log(`📧 [EMAIL NOTIFICATION] -> ${to}`);
  console.log(`📌 Subject: ${subject}`);
  if (otpPreview) {
    console.log(`🔐 Dev OTP Preview: ${otpPreview}`);
  } else if (text && process.env.NODE_ENV !== 'production') {
    console.log(`📄 Message:\n${text}`);
  }
  console.log(`======================================================\n`);

  // Skip live external network calls during automated test suites
  if (process.env.SKIP_LIVE_EMAIL === 'true') {
    return {
      success: true,
      delivered: false,
      previewMode: true,
      message: 'Live email skipped (SKIP_LIVE_EMAIL=true).',
    };
  }

  // 1. Primary: Resend API
  if (getResendClient()) {
    const res = await sendWithResend({ to, subject, html, text, idempotencyKey });
    if (res?.delivered) {
      console.log(`✅ Email delivered via Resend to ${to} (Id: ${res.messageId})`);
      return res;
    }
    console.warn(`⚠️ Resend delivery failed (${res?.error || 'unknown error'}).`);
    return res;
  }

  // 2. Fallback: SMTP (if configured)
  const smtp = getSmtpTransporter();
  if (smtp) {
    try {
      const from = process.env.SMTP_FROM || `"BillDesk" <${process.env.SMTP_USER}>`;
      const info = await smtp.sendMail({ from, to, subject, html, text });
      console.log(`✅ Email delivered via SMTP to ${to} (MessageId: ${info.messageId})`);
      return { success: true, provider: 'smtp', messageId: info.messageId, delivered: true };
    } catch (err) {
      console.error(`⚠️ SMTP delivery failed: ${err.message}.`);
      return { success: true, provider: 'smtp', delivered: false, error: err.message, previewMode: true };
    }
  }

  // 3. Preview mode (no email provider configured)
  return {
    success: true,
    delivered: false,
    previewMode: true,
    message: 'Preview logged to console. Configure RESEND_API_KEY in server/.env to send live emails.',
  };
}

module.exports = {
  sendOtpEmail,
};
