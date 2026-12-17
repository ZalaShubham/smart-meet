const nodemailer = require('nodemailer');
const env = require('../config/env');

function isSmtpConfigured() {
  if (env.isTest) return false;
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

let cachedTransporter = null;

function getTransporter() {
  if (!isSmtpConfigured()) {
    return null;
  }
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }
  return cachedTransporter;
}

async function sendPasswordResetEmail({ to, name, resetUrl }) {
  const transporter = getTransporter();
  if (!transporter) {
    return {
      delivered: false,
      status: 'not_configured',
      message: 'SMTP credentials are not configured in environment variables.',
    };
  }

  const info = await transporter.sendMail({
    from: env.smtp.from,
    to,
    subject: `${env.appName} — Password Reset Request`,
    text: `Hello ${name},\n\nWe received a request to reset your ${env.appName} password.\nReset link (valid for 15 minutes): ${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    html: `
      <div style="font-family: Inter, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a;">
        <h2 style="margin-bottom: 12px; color: #4f46e5;">${env.appName} Password Reset</h2>
        <p>Hello ${name},</p>
        <p>We received a request to reset your password. This link is valid for <strong>15 minutes</strong>.</p>
        <p style="margin: 24px 0;">
          <a href="${resetUrl}" style="background: #4f46e5; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; display: inline-block;">
            Reset Password
          </a>
        </p>
        <p style="font-size: 13px; color: #64748b;">If you did not request this, you can safely ignore this email.</p>
      </div>
    `,
  });

  return {
    delivered: true,
    status: 'sent',
    messageId: info.messageId,
  };
}

async function sendGenericEmail({ to, subject, text, html }) {
  const transporter = getTransporter();
  if (!transporter) {
    return {
      delivered: false,
      status: 'not_configured',
      message: 'SMTP credentials are not configured in environment variables.',
    };
  }

  const info = await transporter.sendMail({
    from: env.smtp.from,
    to,
    subject,
    text,
    html: html || `<pre style="font-family: Inter, Arial, sans-serif; white-space: pre-wrap;">${text}</pre>`,
  });

  return {
    delivered: true,
    status: 'sent',
    messageId: info.messageId,
  };
}

module.exports = {
  isSmtpConfigured,
  sendPasswordResetEmail,
  sendGenericEmail,
};
