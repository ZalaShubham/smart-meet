const Meeting = require('../models/Meeting');
const Invitation = require('../models/Invitation');
const Member = require('../models/Member');
const Organization = require('../models/Organization');
const Attendance = require('../models/Attendance');
const QRToken = require('../models/QRToken');
const FaceVerificationLog = require('../models/FaceVerificationLog');
const { runAbsentDetectionForMeeting } = require('../services/attendanceSummaryService');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { recordAudit } = require('../services/auditService');
const {
  interpolateTemplate,
  dispatchNotification,
} = require('../services/notificationService');

function formatDateNice(dateVal) {
  return new Date(dateVal).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const listMeetings = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, status = 'all', organizationId = 'all', search = '' } = req.query;
  const pageNum = Math.max(1, Number(page));
  const limitNum = Math.min(100, Math.max(1, Number(limit)));

  const filter = {};
  if (status && status !== 'all') {
    if (status === 'upcoming') {
      filter.status = { $in: ['scheduled', 'active'] };
    } else {
      filter.status = status;
    }
  }
  if (req.user?.role === 'meeting_admin' && req.user?.organizationId) {
    filter.organizationId = req.user.organizationId;
  } else if (organizationId && organizationId !== 'all') {
    filter.organizationId = organizationId;
  }
  if (search) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ title: regex }, { venue: regex }, { description: regex }];
  }

  const skip = (pageNum - 1) * limitNum;
  const [meetings, total] = await Promise.all([
    Meeting.find(filter)
      .populate('organizationId', 'name code')
      .populate('organizerId', 'name email')
      .sort({ meetingDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Meeting.countDocuments(filter),
  ]);

  const meetingIds = meetings.map((m) => m._id);
  const invCounts = meetingIds.length
    ? await Invitation.aggregate([
        { $match: { meetingId: { $in: meetingIds } } },
        { $group: { _id: '$meetingId', invitedCount: { $sum: 1 } } },
      ])
    : [];
  const countMap = new Map(invCounts.map((c) => [c._id.toString(), c.invitedCount]));

  const items = meetings.map((m) => ({
    ...m,
    id: m._id,
    invitedCount: countMap.get(m._id.toString()) || 0,
  }));

  return sendSuccess(res, {
    message: 'Meetings retrieved',
    data: { items },
    meta: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
  });
});

const getMeeting = asyncHandler(async (req, res) => {
  const meeting = await Meeting.findById(req.params.id)
    .populate('organizationId', 'name code')
    .populate('organizerId', 'name email')
    .lean();

  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  const invitations = await Invitation.find({ meetingId: meeting._id })
    .populate('memberId', 'memberId fullName email mobile status')
    .sort({ createdAt: -1 })
    .lean();

  return sendSuccess(res, {
    message: 'Meeting details retrieved',
    data: {
      meeting: { ...meeting, id: meeting._id },
      invitations: invitations.map((i) => ({ ...i, id: i._id })),
    },
  });
});

const createMeeting = asyncHandler(async (req, res) => {
  const {
    organizationId,
    title,
    description = '',
    meetingDate,
    startTime,
    endTime,
    venue,
    meetingType = 'general',
    isImportant = false,
    qrOpenTime = null,
    qrCloseTime = null,
    gracePeriodMinutes = 15,
    qrValiditySeconds = 120,
    status = 'scheduled',
    requireFaceVerification = false,
    requireLiveness = false,
    requireLocationSignal = false,
    venueCoordinates = null,
    invitationTemplate,
    invitedMemberIds = [],
  } = req.body;

  const effectiveOrgId =
    req.user?.role === 'meeting_admin' && req.user?.organizationId
      ? req.user.organizationId
      : organizationId;

  if (!effectiveOrgId || !title || !meetingDate || !startTime || !endTime || !venue) {
    throw new AppError(
      'Organization, title, date, start time, end time, and venue are required',
      400,
      'VALIDATION_ERROR'
    );
  }

  const org = await Organization.findById(effectiveOrgId).lean();
  if (!org) {
    throw new AppError('Organization not found', 404, 'ORG_NOT_FOUND');
  }

  const meeting = await Meeting.create({
    organizationId,
    title,
    description,
    meetingDate,
    startTime,
    endTime,
    venue,
    meetingType,
    isImportant,
    organizerId: req.user._id,
    organizerName: req.user.name,
    qrOpenTime: qrOpenTime || null,
    qrCloseTime: qrCloseTime || null,
    gracePeriodMinutes,
    qrValiditySeconds,
    status,
    requireFaceVerification,
    requireLiveness,
    requireLocationSignal,
    venueCoordinates: venueCoordinates || undefined,
    invitationTemplate: invitationTemplate || undefined,
    createdBy: req.user._id,
  });

  if (Array.isArray(invitedMemberIds) && invitedMemberIds.length > 0) {
    const validMembers = await Member.find({
      _id: { $in: invitedMemberIds },
      organizationId,
      status: 'active',
    }).lean();

    if (validMembers.length > 0) {
      const invDocs = validMembers.map((m) => ({
        meetingId: meeting._id,
        memberId: m._id,
        organizationId,
        status: 'pending',
        addedBy: req.user._id,
      }));
      await Invitation.insertMany(invDocs, { ordered: false }).catch(() => {});
    }
  }

  await recordAudit({
    actorId: req.user._id,
    action: 'MEETING_CREATED',
    entityType: 'Meeting',
    entityId: meeting._id,
    after: { title: meeting.title, meetingDate: meeting.meetingDate, status: meeting.status },
    req,
  });

  const populated = await Meeting.findById(meeting._id)
    .populate('organizationId', 'name code')
    .lean();

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Meeting created successfully',
    data: { meeting: { ...populated, id: populated._id } },
  });
});

const updateMeeting = asyncHandler(async (req, res) => {
  const meeting = await Meeting.findById(req.params.id);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  const before = {
    title: meeting.title,
    meetingDate: meeting.meetingDate,
    startTime: meeting.startTime,
    venue: meeting.venue,
    status: meeting.status,
  };

  allowedFields = [
    'title',
    'description',
    'meetingDate',
    'startTime',
    'endTime',
    'venue',
    'meetingType',
    'isImportant',
    'qrOpenTime',
    'qrCloseTime',
    'gracePeriodMinutes',
    'qrValiditySeconds',
    'status',
    'requireFaceVerification',
    'requireLiveness',
    'requireLocationSignal',
    'venueCoordinates',
    'invitationTemplate',
  ];

  allowedFields.forEach((field) => {
    if (req.body[field] !== undefined) {
      meeting[field] = req.body[field];
    }
  });

  if (meeting.status === 'cancelled' || meeting.status === 'completed') {
    meeting.isAttendanceActive = false;
  }

  await meeting.save();

  await recordAudit({
    actorId: req.user._id,
    action: 'MEETING_UPDATED',
    entityType: 'Meeting',
    entityId: meeting._id,
    before,
    after: {
      title: meeting.title,
      meetingDate: meeting.meetingDate,
      startTime: meeting.startTime,
      venue: meeting.venue,
      status: meeting.status,
    },
    req,
  });

  return sendSuccess(res, {
    message: 'Meeting updated successfully',
    data: { meeting: { ...meeting.toObject(), id: meeting._id } },
  });
});

const duplicateMeeting = asyncHandler(async (req, res) => {
  const source = await Meeting.findById(req.params.id).lean();
  if (!source) {
    throw new AppError('Source meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  const copy = await Meeting.create({
    organizationId: source.organizationId,
    title: `${source.title} (Copy)`,
    description: source.description,
    meetingDate: source.meetingDate,
    startTime: source.startTime,
    endTime: source.endTime,
    venue: source.venue,
    meetingType: source.meetingType,
    isImportant: source.isImportant,
    organizerId: req.user._id,
    organizerName: req.user.name,
    gracePeriodMinutes: source.gracePeriodMinutes,
    qrValiditySeconds: source.qrValiditySeconds,
    status: 'draft',
    requireFaceVerification: source.requireFaceVerification,
    requireLiveness: source.requireLiveness,
    requireLocationSignal: source.requireLocationSignal,
    venueCoordinates: source.venueCoordinates,
    invitationTemplate: source.invitationTemplate,
    createdBy: req.user._id,
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'MEETING_DUPLICATED',
    entityType: 'Meeting',
    entityId: copy._id,
    after: { sourceMeetingId: source._id, title: copy.title },
    req,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Meeting duplicated as draft',
    data: { meeting: { ...copy.toObject(), id: copy._id } },
  });
});

const deleteMeeting = asyncHandler(async (req, res) => {
  const meeting = await Meeting.findById(req.params.id);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  await Promise.all([
    Invitation.deleteMany({ meetingId: meeting._id }),
    Attendance.deleteMany({ meetingId: meeting._id }),
    QRToken.deleteMany({ meetingId: meeting._id }),
    FaceVerificationLog.deleteMany({ meetingId: meeting._id }),
  ]);
  await meeting.deleteOne();

  await recordAudit({
    actorId: req.user._id,
    action: 'MEETING_DELETED',
    entityType: 'Meeting',
    entityId: meeting._id,
    before: { title: meeting.title },
    req,
  });

  return sendSuccess(res, { message: 'Meeting deleted successfully' });
});

const addInvitations = asyncHandler(async (req, res) => {
  const meeting = await Meeting.findById(req.params.id);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  const { memberIds = [], inviteAllOrgMembers = false } = req.body;
  const memberFilter = { organizationId: meeting.organizationId, status: 'active' };
  if (!inviteAllOrgMembers) {
    if (!Array.isArray(memberIds) || memberIds.length === 0) {
      throw new AppError('Provide memberIds or set inviteAllOrgMembers=true', 400, 'VALIDATION_ERROR');
    }
    memberFilter._id = { $in: memberIds };
  }

  const members = await Member.find(memberFilter).lean();
  const existingInvitations = await Invitation.find({ meetingId: meeting._id })
    .select('memberId')
    .lean();
  const existingSet = new Set(existingInvitations.map((i) => i.memberId.toString()));

  const newMembers = members.filter((m) => !existingSet.has(m._id.toString()));
  if (newMembers.length > 0) {
    await Invitation.insertMany(
      newMembers.map((m) => ({
        meetingId: meeting._id,
        memberId: m._id,
        organizationId: meeting.organizationId,
        status: 'pending',
        addedBy: req.user._id,
      })),
      { ordered: false }
    ).catch(() => {});
  }

  await recordAudit({
    actorId: req.user._id,
    action: 'INVITATIONS_ADDED',
    entityType: 'Meeting',
    entityId: meeting._id,
    after: { addedCount: newMembers.length, skippedExisting: members.length - newMembers.length },
    req,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: `Added ${newMembers.length} invitation(s) (${members.length - newMembers.length} already invited)`,
    data: {
      addedCount: newMembers.length,
      alreadyInvitedCount: members.length - newMembers.length,
    },
  });
});

const sendInvitations = asyncHandler(async (req, res) => {
  const meeting = await Meeting.findById(req.params.id);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  const {
    channels = ['email'],
    customTemplate = null,
    isReminder = false,
  } = req.body;

  const invitations = await Invitation.find({ meetingId: meeting._id })
    .populate('memberId')
    .lean();

  if (invitations.length === 0) {
    throw new AppError('No members invited to this meeting yet', 400, 'NO_INVITATIONS');
  }

  const templateText = customTemplate || meeting.invitationTemplate;
  let sentCount = 0;
  let failedCount = 0;

  for (const inv of invitations) {
    const member = inv.memberId;
    if (!member) continue;

    const body = interpolateTemplate(templateText, {
      name: member.fullName,
      title: meeting.title,
      date: formatDateNice(meeting.meetingDate),
      time: `${meeting.startTime} - ${meeting.endTime}`,
      venue: meeting.venue,
    });

    const updates = { sentAt: new Date() };
    let anySent = false;

    if (channels.includes('whatsapp') && member.mobile) {
      const notif = await dispatchNotification({
        organizationId: meeting.organizationId,
        meetingId: meeting._id,
        member,
        channel: 'whatsapp',
        category: isReminder ? 'reminder' : 'invitation',
        recipient: member.mobile,
        message: body,
        dedupeKey: isReminder
          ? null
          : `inv:wa:${meeting._id}:${member._id}`,
        createdBy: req.user._id,
      });
      updates.whatsappStatus =
        notif.status === 'skipped_opt_out' ? 'skipped' : notif.status;
      if (notif.status === 'sent') anySent = true;
    }

    if (channels.includes('email') && member.email) {
      const notif = await dispatchNotification({
        organizationId: meeting.organizationId,
        meetingId: meeting._id,
        member,
        channel: 'email',
        category: isReminder ? 'reminder' : 'invitation',
        recipient: member.email,
        subject: `${isReminder ? 'Reminder: ' : 'Invitation: '}${meeting.title}`,
        message: body,
        dedupeKey: isReminder
          ? null
          : `inv:email:${meeting._id}:${member._id}`,
        createdBy: req.user._id,
      });
      updates.emailStatus =
        notif.status === 'skipped_opt_out' ? 'skipped' : notif.status;
      if (notif.status === 'sent') anySent = true;
    }

    if (anySent) {
      updates.status = 'sent';
      sentCount += 1;
    } else if (inv.status === 'pending') {
      updates.status = 'failed';
      failedCount += 1;
    }

    await Invitation.updateOne({ _id: inv._id }, { $set: updates });
  }

  await recordAudit({
    actorId: req.user._id,
    action: isReminder ? 'MEETING_REMINDERS_SENT' : 'MEETING_INVITATIONS_SENT',
    entityType: 'Meeting',
    entityId: meeting._id,
    after: { channels, total: invitations.length, sentCount, failedCount },
    req,
  });

  return sendSuccess(res, {
    message: `Processed ${invitations.length} invitation(s): ${sentCount} sent, ${failedCount} failed/unconfigured`,
    data: { total: invitations.length, sentCount, failedCount },
  });
});

const updateInvitationExcuseOrRsvp = asyncHandler(async (req, res) => {
  const { invitationId } = req.params;
  const { status, isExcused, excuseReason } = req.body;

  const invitation = await Invitation.findById(invitationId);
  if (!invitation) {
    throw new AppError('Invitation not found', 404, 'INVITATION_NOT_FOUND');
  }

  if (status && ['accepted', 'declined'].includes(status)) {
    invitation.status = status;
    invitation.respondedAt = new Date();
  }
  if (typeof isExcused === 'boolean') {
    invitation.isExcused = isExcused;
    invitation.excuseReason = excuseReason || '';
    invitation.excuseApprovedBy = isExcused ? req.user._id : null;
  }

  await invitation.save();

  return sendSuccess(res, {
    message: 'Invitation updated',
    data: { invitation: { ...invitation.toObject(), id: invitation._id } },
  });
});

// Member-facing invitations & upcoming meetings
const getMyMeetingsAndInvitations = asyncHandler(async (req, res) => {
  const member = await Member.findOne({
    $or: [{ userId: req.user._id }, { email: req.user.email }, { mobile: req.user.mobile }],
  }).lean();

  if (!member) {
    return sendSuccess(res, {
      message: 'No linked member profile found for this account yet',
      data: { member: null, invitations: [], upcomingMeetings: [] },
    });
  }

  const invitations = await Invitation.find({ memberId: member._id })
    .populate({
      path: 'meetingId',
      populate: { path: 'organizationId', select: 'name code' },
    })
    .sort({ createdAt: -1 })
    .lean();

  const validInvitations = invitations
    .filter((i) => i.meetingId)
    .map((i) => ({ ...i, id: i._id }));

  const upcomingMeetings = validInvitations
    .filter((i) => ['scheduled', 'active'].includes(i.meetingId.status))
    .map((i) => ({
      ...i.meetingId,
      id: i.meetingId._id,
      invitationId: i._id,
      invitationStatus: i.status,
    }));

  return sendSuccess(res, {
    message: 'Member invitations retrieved',
    data: {
      member: { ...member, id: member._id },
      invitations: validInvitations,
      upcomingMeetings,
    },
  });
});

const getMeetingHistoryList = asyncHandler(async (req, res) => {
  const { organizationId = 'all', search = '', status = 'completed' } = req.query;

  const filter = {};
  if (status === 'all_past') {
    filter.status = { $in: ['completed', 'cancelled'] };
  } else {
    filter.status = status;
  }
  if (req.user?.role === 'meeting_admin' && req.user?.organizationId) {
    filter.organizationId = req.user.organizationId;
  } else if (organizationId && organizationId !== 'all') {
    filter.organizationId = organizationId;
  }
  if (search) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ title: regex }, { venue: regex }, { description: regex }];
  }

  const meetings = await Meeting.find(filter)
    .populate('organizationId', 'name code')
    .populate('organizerId', 'name email')
    .sort({ meetingDate: -1, createdAt: -1 })
    .limit(100)
    .lean();

  const meetingIds = meetings.map((m) => m._id);

  const [invCounts, attStats] = meetingIds.length
    ? await Promise.all([
        Invitation.aggregate([
          { $match: { meetingId: { $in: meetingIds } } },
          { $group: { _id: '$meetingId', invitedCount: { $sum: 1 } } },
        ]),
        Attendance.aggregate([
          { $match: { meetingId: { $in: meetingIds } } },
          {
            $group: {
              _id: { meetingId: '$meetingId', status: '$status', attendeeType: '$attendeeType' },
              count: { $sum: 1 },
            },
          },
        ]),
      ])
    : [[], []];

  const invMap = new Map(invCounts.map((c) => [c._id.toString(), c.invitedCount]));
  const statsMap = new Map();

  attStats.forEach((row) => {
    const mId = row._id.meetingId.toString();
    if (!statsMap.has(mId)) {
      statsMap.set(mId, {
        presentCount: 0,
        lateCount: 0,
        absentCount: 0,
        excusedCount: 0,
        guestCount: 0,
      });
    }
    const entry = statsMap.get(mId);
    if (row._id.attendeeType === 'guest') {
      entry.guestCount += row.count;
    } else if (row._id.status === 'present') {
      entry.presentCount += row.count;
    } else if (row._id.status === 'late') {
      entry.presentCount += row.count;
      entry.lateCount += row.count;
    } else if (row._id.status === 'absent') {
      entry.absentCount += row.count;
    } else if (row._id.status === 'excused') {
      entry.excusedCount += row.count;
    }
  });

  const items = meetings.map((m) => {
    const mId = m._id.toString();
    const s = statsMap.get(mId) || {
      presentCount: 0,
      lateCount: 0,
      absentCount: 0,
      excusedCount: 0,
      guestCount: 0,
    };
    return {
      ...m,
      id: m._id,
      invitedCount: invMap.get(mId) || 0,
      ...s,
    };
  });

  return sendSuccess(res, {
    message: 'Meeting history retrieved',
    data: { items },
  });
});

const getMeetingHistoryDetails = asyncHandler(async (req, res) => {
  const meeting = await Meeting.findById(req.params.id)
    .populate('organizationId', 'name code')
    .populate('organizerId', 'name email')
    .lean();

  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  const [invitations, attendanceRecords] = await Promise.all([
    Invitation.find({ meetingId: meeting._id })
      .populate('memberId', 'memberId fullName email mobile')
      .lean(),
    Attendance.find({ meetingId: meeting._id })
      .populate('memberId', 'memberId fullName email mobile')
      .populate('guestId', 'fullName mobile purpose')
      .sort({ checkInTime: -1, createdAt: -1 })
      .lean(),
  ]);

  const counts = {
    totalInvited: invitations.length,
    attendedCount: 0,
    presentCount: 0,
    lateCount: 0,
    absentCount: 0,
    excusedCount: 0,
    pendingCount: 0,
    rejectedCount: 0,
    guestCount: 0,
  };

  attendanceRecords.forEach((a) => {
    if (a.attendeeType === 'guest') {
      counts.guestCount += 1;
      return;
    }
    if (a.status === 'present') {
      counts.attendedCount += 1;
      counts.presentCount += 1;
    } else if (a.status === 'late') {
      counts.attendedCount += 1;
      counts.lateCount += 1;
    } else if (a.status === 'absent') {
      counts.absentCount += 1;
    } else if (a.status === 'excused') {
      counts.excusedCount += 1;
    } else if (a.status === 'pending_verification') {
      counts.pendingCount += 1;
    } else if (a.status === 'rejected') {
      counts.rejectedCount += 1;
    }
  });

  return sendSuccess(res, {
    message: 'Meeting history details retrieved',
    data: {
      meeting: { ...meeting, id: meeting._id },
      counts,
      attendees: attendanceRecords.map((a) => ({ ...a, id: a._id })),
      invitations: invitations.map((i) => ({ ...i, id: i._id })),
    },
  });
});

const completeMeeting = asyncHandler(async (req, res) => {
  const meeting = await Meeting.findById(req.params.id);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }
  if (meeting.status === 'cancelled') {
    throw new AppError('Cannot complete a cancelled meeting', 400, 'MEETING_CANCELLED');
  }

  // Invalidate all active QR codes immediately
  await QRToken.updateMany(
    { meetingId: meeting._id, isRevoked: false },
    { $set: { isRevoked: true } }
  );

  // Marks meeting completed, sets isAttendanceActive=false, and runs idempotent absent detection
  const absentResult = await runAbsentDetectionForMeeting(meeting._id);

  await recordAudit({
    actorId: req.user._id,
    action: 'MEETING_COMPLETED',
    entityType: 'Meeting',
    entityId: meeting._id,
    after: {
      status: 'completed',
      newlyMarkedAbsent: absentResult.newlyMarkedCount,
      totalAbsent: absentResult.totalAbsentCount,
    },
    req,
  });

  return sendSuccess(res, {
    message: 'Meeting marked completed. QR codes invalidated and absent detection finished.',
    data: absentResult,
  });
});

module.exports = {
  listMeetings,
  getMeeting,
  getMeetingHistoryList,
  getMeetingHistoryDetails,
  createMeeting,
  updateMeeting,
  completeMeeting,
  duplicateMeeting,
  deleteMeeting,
  addInvitations,
  sendInvitations,
  updateInvitationExcuseOrRsvp,
  getMyMeetingsAndInvitations,
};
