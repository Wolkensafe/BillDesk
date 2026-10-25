const nodemailer = require('nodemailer');
require('dotenv').config();

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'wolkensafe@gmail.com';
const APP_URL = process.env.APP_URL || 'http://localhost:3002';
const API_URL = process.env.API_URL || 'http://localhost:5050';

let transporter = null;

function getTransporter() {
  if (transporter) return transporter;

  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (user && pass) {
    transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
  }

  return transporter;
}

/**
 * Send organization signup approval request to admin (wolkensafe@gmail.com)
 */
async function sendApprovalRequestEmail(org) {
  const approveUrl = `${API_URL}/api/auth/approve?token=${encodeURIComponent(org.approvalToken)}`;
  const rejectUrl = `${API_URL}/api/auth/reject?token=${encodeURIComponent(org.approvalToken)}`;

  const subject = `🔔 [BillDesk] New Organization Approval Request: ${org.orgName}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #ffffff;">
      <div style="text-align: center; padding-bottom: 20px; border-bottom: 2px solid #3b82f6;">
        <h1 style="color: #1e293b; margin: 0; font-size: 24px;">BillDesk Organization Approval</h1>
        <p style="color: #64748b; margin: 5px 0 0 0; font-size: 14px;">A new organization has registered and requires your approval.</p>
      </div>

      <div style="padding: 20px 0;">
        <h3 style="color: #334155; margin-top: 0;">Organization Details:</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 20px;">
          <tr>
            <td style="padding: 8px 12px; background-color: #f8fafc; font-weight: bold; width: 140px; border-bottom: 1px solid #e2e8f0;">Organization:</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">${org.orgName}</td>
          </tr>
          ${org.username ? `
          <tr>
            <td style="padding: 8px 12px; background-color: #f8fafc; font-weight: bold; border-bottom: 1px solid #e2e8f0;">Username:</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;"><strong>${org.username}</strong></td>
          </tr>` : ''}
          ${org.logo ? `
          <tr>
            <td style="padding: 8px 12px; background-color: #f8fafc; font-weight: bold; border-bottom: 1px solid #e2e8f0;">Logo:</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;"><img src="${org.logo}" alt="Logo" style="max-height: 48px; max-width: 140px; object-fit: contain; border-radius: 4px; border: 1px solid #e2e8f0; padding: 2px;" /></td>
          </tr>` : ''}
          <tr>
            <td style="padding: 8px 12px; background-color: #f8fafc; font-weight: bold; border-bottom: 1px solid #e2e8f0;">Contact Person:</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">${org.contactName || org.username || 'N/A'}</td>
          </tr>
          <tr>
            <td style="padding: 8px 12px; background-color: #f8fafc; font-weight: bold; border-bottom: 1px solid #e2e8f0;">Email:</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;"><a href="mailto:${org.email}">${org.email}</a></td>
          </tr>
          <tr>
            <td style="padding: 8px 12px; background-color: #f8fafc; font-weight: bold; border-bottom: 1px solid #e2e8f0;">Phone:</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">${org.phone}</td>
          </tr>
          ${org.address ? `
          <tr>
            <td style="padding: 8px 12px; background-color: #f8fafc; font-weight: bold; border-bottom: 1px solid #e2e8f0;">Address:</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">${org.address}</td>
          </tr>` : ''}
          ${org.gstin ? `
          <tr>
            <td style="padding: 8px 12px; background-color: #f8fafc; font-weight: bold; border-bottom: 1px solid #e2e8f0;">GSTIN:</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">${org.gstin}</td>
          </tr>` : ''}
          <tr>
            <td style="padding: 8px 12px; background-color: #f8fafc; font-weight: bold; border-bottom: 1px solid #e2e8f0;">Registered At:</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0;">${new Date().toLocaleString()}</td>
          </tr>
        </table>

        <div style="background-color: #eff6ff; border-left: 4px solid #3b82f6; padding: 12px 16px; border-radius: 4px; margin-bottom: 24px;">
          <p style="margin: 0; color: #1e40af; font-size: 13px;">
            <strong>Default Credentials upon approval:</strong><br>
            • User ID: <strong>${org.phone}</strong> or <strong>${org.email}</strong><br>
            • Password: <strong>admin123</strong> (User must change on first login)
          </p>
        </div>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${approveUrl}" style="background-color: #10b981; color: white; padding: 12px 28px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 15px; display: inline-block; margin-right: 12px; box-shadow: 0 2px 4px rgba(16, 185, 129, 0.3);">
            ✅ Approve Organization
          </a>
          <a href="${rejectUrl}" style="background-color: #ef4444; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 15px; display: inline-block;">
            ❌ Reject
          </a>
        </div>

        <p style="font-size: 12px; color: #94a3b8; text-align: center; margin-top: 15px;">
          Direct Approval URL:<br>
          <a href="${approveUrl}" style="color: #3b82f6; word-break: break-all;">${approveUrl}</a>
        </p>
      </div>

      <div style="border-top: 1px solid #e2e8f0; padding-top: 16px; font-size: 12px; color: #94a3b8; text-align: center;">
        BillDesk Automated Multi-Tenant Onboarding System
      </div>
    </div>
  `;

  return deliverEmail({
    to: ADMIN_EMAIL,
    subject,
    html,
    action: 'APPROVAL_REQUEST',
    metadata: { orgId: org.orgId, orgName: org.orgName, approveUrl },
  });
}

/**
 * Send welcome & credentials email to the organization once approved
 */
async function sendOrganizationApprovedEmail(org) {
  const loginUrl = APP_URL;
  const subject = `🎉 Welcome to BillDesk! Your Organization "${org.orgName}" is Approved`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #ffffff;">
      <div style="text-align: center; padding-bottom: 20px; border-bottom: 2px solid #10b981;">
        <h1 style="color: #1e293b; margin: 0; font-size: 24px;">Your Account is Ready!</h1>
        <p style="color: #64748b; margin: 5px 0 0 0; font-size: 14px;">Your organization has been approved by the administrator.</p>
      </div>

      <div style="padding: 20px 0;">
        <p style="font-size: 15px; color: #334155;">Hello <strong>${org.contactName || org.orgName}</strong>,</p>
        <p style="font-size: 14px; color: #475569;">
          Your organization <strong>${org.orgName}</strong> has been successfully approved and your database has been initialized!
        </p>

        <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 18px; margin: 20px 0;">
          <h4 style="margin: 0 0 12px 0; color: #0f172a; font-size: 15px;">Your Login Credentials:</h4>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <tr>
              <td style="padding: 6px 0; color: #64748b; width: 140px;">User ID (Email):</td>
              <td style="padding: 6px 0; font-weight: bold; color: #0f172a;">${org.email}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #64748b;">User ID (Phone):</td>
              <td style="padding: 6px 0; font-weight: bold; color: #0f172a;">${org.phone}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #64748b;">Temporary Password:</td>
              <td style="padding: 6px 0; font-family: monospace; font-size: 16px; font-weight: bold; color: #2563eb;">admin123</td>
            </tr>
          </table>
        </div>

        <div style="background-color: #fef3c7; border-left: 4px solid #f59e0b; padding: 12px 16px; border-radius: 4px; margin-bottom: 24px;">
          <p style="margin: 0; color: #92400e; font-size: 13px;">
            ⚠️ <strong>Security Note:</strong> You will be prompted to set a new password on your first login.
          </p>
        </div>

        <div style="text-align: center; margin: 30px 0;">
          <a href="${loginUrl}" style="background-color: #2563eb; color: white; padding: 12px 32px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 15px; display: inline-block;">
            🚀 Login to BillDesk
          </a>
        </div>
      </div>

      <div style="border-top: 1px solid #e2e8f0; padding-top: 16px; font-size: 12px; color: #94a3b8; text-align: center;">
        Need help? Contact support or reply directly to this email.
      </div>
    </div>
  `;

  return deliverEmail({
    to: org.email,
    subject,
    html,
    action: 'APPROVAL_CONFIRMATION',
    metadata: { orgId: org.orgId, email: org.email },
  });
}

/**
 * Deliver email via SMTP if configured, or print formatted preview in console
 */
async function deliverEmail({ to, subject, html, action, metadata }) {
  const client = getTransporter();

  console.log(`\n======================================================`);
  console.log(`📧 [EMAIL NOTIFICATION] -> ${to}`);
  console.log(`📌 Subject: ${subject}`);
  if (metadata && metadata.approveUrl) {
    console.log(`🔗 1-Click Approve Link:\n👉 ${metadata.approveUrl}`);
  }
  console.log(`======================================================\n`);

  if (client) {
    try {
      const from = process.env.SMTP_FROM || `"BillDesk" <${process.env.SMTP_USER}>`;
      const info = await client.sendMail({ from, to, subject, html });
      console.log(`✅ Real email delivered to ${to} (MessageId: ${info.messageId})`);
      return { success: true, messageId: info.messageId, delivered: true };
    } catch (err) {
      console.error(`⚠️ SMTP delivery failed: ${err.message}. (Preview logged above).`);
      return { success: true, delivered: false, error: err.message, preview: true };
    }
  }

  // Preview mode (no SMTP configured)
  return {
    success: true,
    delivered: false,
    previewMode: true,
    message: `Preview logged to console. To send live emails, configure SMTP_USER & SMTP_PASS in server/.env`,
  };
}

module.exports = {
  ADMIN_EMAIL,
  sendApprovalRequestEmail,
  sendOrganizationApprovedEmail,
};
