const Notification = require('../models/Notification');
const Member = require('../models/Member');
const Attendance = require('../models/Attendance');
const Meeting = require('../models/Meeting');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { recordAudit } = require('../services/auditService');
const {
  isWhatsAppConfigured,
  isEmailConfigured,
  interpolateTemplate,
  dispatchNotification,
  retryNotification,
} = require('../services/notificationService');

const DEFAULT_ABSENT_TEMPLATE =
  'Hello {{name}},\n\nYou were invited to today\'s meeting ({{title}}), but our attendance records show that you could not attend.\n\nWe missed your presence.\n\nPlease try to join our next meeting on time.\n\nThank you.';

const getNotificationConfigStatus = asyncHandler(async (_req, res) => {
  return sendSuccess(res, {
    message: 'Notification channel configuration status',
    data: {
      whatsappConfigured: isWhatsAppConfigured(),
      emailConfigured: isEmailConfigured(),
    },
  });
});

const listNotifications = asyncHandler(async (req, res) => {
  const { channel = 'all', status = 'all', page = 1, limit = 30 } = req.query;
  const pageNum = Math.max(1, Number(page));
  const limitNum = Math.min(100, Math.max(1, Number(limit)));

  const filter = {};
  if (channel !== 'all') filter.channel = channel;
  if (status !== 'all') filter.status = status;

  const [items, total] = await Promise.all([
    Notification.find(filter)
      .populate('meetingId', 'title')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .lean(),
    Notification.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    message: 'Notification history retrieved',
    data: { items: items.map((n) => ({ ...n, id: n._id })) },
    meta: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  });
});

const sendBulkOrCustomNotification = asyncHandler(async (req, res) => {
  const {
    channel = 'email',
    category = 'custom',
    meetingId = null,
    memberIds = [],
    subject = 'SmartMeet Notification',
    messageTemplate,
  } = req.body;

  if (!['whatsapp', 'email'].includes(channel)) {
    throw new AppError('Channel must be whatsapp or email', 400, 'VALIDATION_ERROR');
  }
  if (!messageTemplate || !Array.isArray(memberIds) || memberIds.length === 0) {
    throw new AppError('messageTemplate and memberIds are required', 400, 'VALIDATION_ERROR');
  }

  const meeting = meetingId ? await Meeting.findById(meetingId).lean() : null;
  const members = await Member.find({ _id: { $in: memberIds } }).lean();

  const results = [];
  for (const member of members) {
    const recipient = channel === 'whatsapp' ? member.mobile : member.email;
    if (!recipient) continue;

    const body = interpolateTemplate(messageTemplate, {
      name: member.fullName,
      title: meeting?.title || 'SmartMeet Meeting',
      venue: meeting?.venue || '',
      date: meeting?.meetingDate ? new Date(meeting.meetingDate).toLocaleDateString('en-IN') : '',
    });

    const record = await dispatchNotification({
      organizationId: member.organizationId,
      meetingId: meeting?._id || null,
      member,
      channel,
      category,
      recipient,
      subject,
      message: body,
      createdBy: req.user._id,
    });
    results.push(record);
  }

  await recordAudit({
    actorId: req.user._id,
    action: 'NOTIFICATIONS_DISPATCHED',
    entityType: 'Notification',
    after: { channel, category, count: results.length },
    req,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: `Processed ${results.length} notification(s)`,
    data: { count: results.length, items: results },
  });
});

const sendAbsentNotificationsForMeeting = asyncHandler(async (req, res) => {
  const { meetingId } = req.params;
  const { channels = ['email'], template = DEFAULT_ABSENT_TEMPLATE } = req.body;

  const meeting = await Meeting.findById(meetingId).lean();
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  const absentRows = await Attendance.find({ meetingId: meeting._id, status: 'absent' })
    .populate('memberId')
    .lean();

  let processed = 0;
  for (const row of absentRows) {
    const member = row.memberId;
    if (!member) continue;

    const message = interpolateTemplate(template, {
      name: member.fullName,
      title: meeting.title,
      venue: meeting.venue,
      date: new Date(meeting.meetingDate).toLocaleDateString('en-IN'),
    });

    if (channels.includes('whatsapp') && member.mobile) {
      await dispatchNotification({
        organizationId: meeting.organizationId,
        meetingId: meeting._id,
        member,
        channel: 'whatsapp',
        category: 'absent',
        recipient: member.mobile,
        message,
        dedupeKey: `absent:wa:${meeting._id}:${member._id}`,
        createdBy: req.user._id,
      });
      processed += 1;
    }

    if (channels.includes('email') && member.email) {
      await dispatchNotification({
        organizationId: meeting.organizationId,
        meetingId: meeting._id,
        member,
        channel: 'email',
        category: 'absent',
        recipient: member.email,
        subject: `We missed you at ${meeting.title}`,
        message,
        dedupeKey: `absent:email:${meeting._id}:${member._id}`,
        createdBy: req.user._id,
      });
      processed += 1;
    }
  }

  await recordAudit({
    actorId: req.user._id,
    action: 'ABSENT_NOTIFICATIONS_SENT',
    entityType: 'Meeting',
    entityId: meeting._id,
    after: { processed, channels },
    req,
  });

  return sendSuccess(res, {
    message: `Processed ${processed} absent notification(s)`,
    data: { processed },
  });
});

const retryFailedNotification = asyncHandler(async (req, res) => {
  const updated = await retryNotification(req.params.id);
  if (!updated) {
    throw new AppError('Notification record not found', 404, 'NOT_FOUND');
  }
  return sendSuccess(res, {
    message: `Retry status: ${updated.status}`,
    data: { notification: updated },
  });
});

const markManualWhatsAppSent = asyncHandler(async (req, res) => {
  const record = await Notification.findById(req.params.id);
  if (!record) {
    throw new AppError('Notification record not found', 404, 'NOT_FOUND');
  }
  record.status = 'sent';
  record.providerMessageId = 'wa_me_click_to_chat';
  record.errorMessage = '';
  record.sentAt = new Date();
  await record.save();

  return sendSuccess(res, {
    message: 'Notification marked as sent via WhatsApp Web',
    data: { notification: record },
  });
});

// Meta WhatsApp Webhook Verification
const verifyWhatsAppWebhook = (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token && token === env.whatsapp.verifyToken) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
};

// Meta WhatsApp Delivery Status Webhook
const handleWhatsAppWebhook = asyncHandler(async (req, res) => {
  const entries = req.body?.entry || [];
  for (const entry of entries) {
    for (const change of entry.changes || []) {
      for (const statusObj of change.value?.statuses || []) {
        if (statusObj.id && ['sent', 'delivered', 'failed'].includes(statusObj.status)) {
          await Notification.updateOne(
            { providerMessageId: statusObj.id },
            { $set: { status: statusObj.status } }
          );
        }
      }
    }
  }
  return res.sendStatus(200);
});

module.exports = {
  getNotificationConfigStatus,
  listNotifications,
  sendBulkOrCustomNotification,
  sendAbsentNotificationsForMeeting,
  retryFailedNotification,
  markManualWhatsAppSent,
  verifyWhatsAppWebhook,
  handleWhatsAppWebhook,
};
