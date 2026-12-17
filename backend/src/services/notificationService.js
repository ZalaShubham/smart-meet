const axios = require('axios');
const nodemailer = require('nodemailer');
const env = require('../config/env');
const Notification = require('../models/Notification');

function isWhatsAppConfigured() {
  return Boolean(env.whatsapp.accessToken && env.whatsapp.phoneNumberId);
}

function isEmailConfigured() {
  return Boolean(env.smtp.host && env.smtp.user && env.smtp.pass);
}

let emailTransporter = null;
function getEmailTransporter() {
  if (!isEmailConfigured()) return null;
  if (!emailTransporter) {
    emailTransporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }
  return emailTransporter;
}

function interpolateTemplate(template, vars = {}) {
  return String(template || '').replace(/\{\{(\w+)\}\}/g, (_match, key) =>
    vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : ''
  );
}

async function sendWhatsAppMessage({ to, message }) {
  if (!isWhatsAppConfigured()) {
    return {
      ok: false,
      error: 'WhatsApp Business Cloud API credentials are not configured in .env',
    };
  }

  const normalizedPhone = String(to).replace(/[^0-9]/g, '');
  const url = `https://graph.facebook.com/${env.whatsapp.apiVersion}/${env.whatsapp.phoneNumberId}/messages`;

  const response = await axios.post(
    url,
    {
      messaging_product: 'whatsapp',
      to: normalizedPhone,
      type: 'text',
      text: { body: message },
    },
    {
      headers: {
        Authorization: `Bearer ${env.whatsapp.accessToken}`,
        'Content-Type': 'application/json',
      },
      timeout: 10000,
    }
  );

  return {
    ok: true,
    providerMessageId: response.data?.messages?.[0]?.id || '',
  };
}

async function sendEmailNotification({ to, subject, message }) {
  const transporter = getEmailTransporter();
  if (!transporter) {
    return {
      ok: false,
      error: 'SMTP credentials are not configured in .env',
    };
  }

  const info = await transporter.sendMail({
    from: env.smtp.from,
    to,
    subject: subject || `${env.appName} Notification`,
    text: message,
  });

  return {
    ok: true,
    providerMessageId: info.messageId || '',
  };
}

async function dispatchNotification({
  organizationId = null,
  meetingId = null,
  member = null,
  channel,
  category = 'custom',
  recipient,
  recipientName = '',
  subject = '',
  message,
  dedupeKey = null,
  createdBy = null,
}) {
  // Check opt-out preferences
  if (member) {
    if (channel === 'whatsapp' && member.optOutWhatsApp) {
      return Notification.create({
        organizationId,
        meetingId,
        memberId: member._id,
        channel,
        category,
        recipient,
        recipientName: recipientName || member.fullName,
        subject,
        message,
        status: 'skipped_opt_out',
        errorMessage: 'Member opted out of WhatsApp notifications',
        createdBy,
      });
    }
    if (channel === 'email' && member.optOutEmail) {
      return Notification.create({
        organizationId,
        meetingId,
        memberId: member._id,
        channel,
        category,
        recipient,
        recipientName: recipientName || member.fullName,
        subject,
        message,
        status: 'skipped_opt_out',
        errorMessage: 'Member opted out of Email notifications',
        createdBy,
      });
    }
  }

  if (dedupeKey) {
    const existing = await Notification.findOne({ dedupeKey }).lean();
    if (existing) {
      return existing;
    }
  }

  const record = new Notification({
    organizationId,
    meetingId,
    memberId: member?._id || null,
    channel,
    category,
    recipient,
    recipientName: recipientName || member?.fullName || '',
    subject,
    message,
    dedupeKey,
    status: 'pending',
    createdBy,
  });

  try {
    const result =
      channel === 'whatsapp'
        ? await sendWhatsAppMessage({ to: recipient, message })
        : await sendEmailNotification({ to: recipient, subject, message });

    if (result.ok) {
      record.status = 'sent';
      record.providerMessageId = result.providerMessageId || '';
      record.sentAt = new Date();
    } else {
      record.status = 'failed';
      record.errorMessage = result.error || 'Delivery failed';
    }
  } catch (err) {
    record.status = 'failed';
    record.errorMessage = err.response?.data?.error?.message || err.message || 'Delivery error';
  }

  await record.save();
  return record;
}

async function retryNotification(notificationId) {
  const record = await Notification.findById(notificationId);
  if (!record) return null;

  record.retryCount += 1;
  try {
    const result =
      record.channel === 'whatsapp'
        ? await sendWhatsAppMessage({ to: record.recipient, message: record.message })
        : await sendEmailNotification({
            to: record.recipient,
            subject: record.subject,
            message: record.message,
          });

    if (result.ok) {
      record.status = 'sent';
      record.providerMessageId = result.providerMessageId || '';
      record.sentAt = new Date();
      record.errorMessage = '';
    } else {
      record.status = 'failed';
      record.errorMessage = result.error || 'Retry failed';
    }
  } catch (err) {
    record.status = 'failed';
    record.errorMessage = err.response?.data?.error?.message || err.message;
  }

  await record.save();
  return record;
}

module.exports = {
  isWhatsAppConfigured,
  isEmailConfigured,
  interpolateTemplate,
  dispatchNotification,
  retryNotification,
};
