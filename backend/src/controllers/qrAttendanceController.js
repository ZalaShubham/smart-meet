const QRCode = require('qrcode');
const Meeting = require('../models/Meeting');
const Member = require('../models/Member');
const Invitation = require('../models/Invitation');
const QRToken = require('../models/QRToken');
const Attendance = require('../models/Attendance');
const ConsentRecord = require('../models/ConsentRecord');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { generateSecureToken, hashToken } = require('../utils/crypto');
const { recordAudit } = require('../services/auditService');
const {
  savePrivateSelfie,
  readPrivateSelfie,
  createSignedSelfieParams,
  verifySignedSelfieParams,
} = require('../services/selfieStorageService');
const { recalculateMemberSummary } = require('../services/attendanceSummaryService');
const { emitMeetingAttendanceUpdate } = require('../sockets/attendanceSocket');

function haversineDistanceMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

const startOrRotateQR = asyncHandler(async (req, res) => {
  const { meetingId } = req.params;
  const { validitySeconds, oneTimeUse = false } = req.body || {};

  const meeting = await Meeting.findById(meetingId);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }
  if (meeting.status === 'cancelled' || meeting.status === 'completed') {
    throw new AppError(
      `Cannot generate QR for a ${meeting.status} meeting`,
      400,
      'INVALID_MEETING_STATUS'
    );
  }

  const ttlSeconds = Math.min(900, Math.max(30, Number(validitySeconds) || meeting.qrValiditySeconds || 120));

  // Revoke previous active tokens for this meeting
  await QRToken.updateMany({ meetingId: meeting._id, isRevoked: false }, { $set: { isRevoked: true } });

  const rawToken = generateSecureToken(24);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

  const qrDoc = await QRToken.create({
    meetingId: meeting._id,
    tokenHash,
    expiresAt,
    oneTimeUse: Boolean(oneTimeUse),
    createdBy: req.user._id,
  });

  meeting.isAttendanceActive = true;
  if (meeting.status === 'scheduled' || meeting.status === 'draft') {
    meeting.status = 'active';
  }
  meeting.qrValiditySeconds = ttlSeconds;
  await meeting.save();

  const checkInUrl = `${env.clientUrl}/check-in?token=${rawToken}`;
  const qrDataUrl = await QRCode.toDataURL(checkInUrl, {
    width: 320,
    margin: 2,
    color: { dark: '#0f172a', light: '#ffffff' },
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'QR_TOKEN_GENERATED',
    entityType: 'QRToken',
    entityId: qrDoc._id,
    after: { meetingId: meeting._id, expiresAt, ttlSeconds },
    req,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Dynamic QR attendance token generated',
    data: {
      qrTokenId: qrDoc._id,
      rawToken,
      checkInUrl,
      qrDataUrl,
      expiresAt,
      validitySeconds: ttlSeconds,
    },
  });
});

const stopAttendance = asyncHandler(async (req, res) => {
  const { meetingId } = req.params;
  const meeting = await Meeting.findById(meetingId);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  await QRToken.updateMany({ meetingId: meeting._id, isRevoked: false }, { $set: { isRevoked: true } });
  meeting.isAttendanceActive = false;
  await meeting.save();

  await recordAudit({
    actorId: req.user._id,
    action: 'QR_ATTENDANCE_STOPPED',
    entityType: 'Meeting',
    entityId: meeting._id,
    req,
  });

  return sendSuccess(res, { message: 'QR attendance stopped and active tokens revoked' });
});

const verifyQRTokenPublic = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const tokenHash = hashToken(token);

  const qrDoc = await QRToken.findOne({ tokenHash }).lean();
  if (!qrDoc || qrDoc.isRevoked || new Date(qrDoc.expiresAt) <= new Date()) {
    throw new AppError('QR code is invalid, revoked, or expired', 400, 'QR_INVALID_OR_EXPIRED');
  }

  const meeting = await Meeting.findById(qrDoc.meetingId)
    .populate('organizationId', 'name code')
    .lean();

  if (!meeting || !meeting.isAttendanceActive || meeting.status === 'cancelled') {
    throw new AppError('Attendance is not currently active for this meeting', 400, 'ATTENDANCE_CLOSED');
  }

  return sendSuccess(res, {
    message: 'QR token verified',
    data: {
      meeting: {
        id: meeting._id,
        title: meeting.title,
        venue: meeting.venue,
        startTime: meeting.startTime,
        endTime: meeting.endTime,
        organizationName: meeting.organizationId?.name || '',
        requireLocationSignal: meeting.requireLocationSignal,
      },
      expiresAt: qrDoc.expiresAt,
    },
  });
});

const submitQRCheckIn = asyncHandler(async (req, res) => {
  const {
    token,
    identifier,
    consentGranted,
    lat,
    lng,
    webauthnVerified = false,
  } = req.body;

  if (!token || !identifier) {
    throw new AppError('QR token and Member ID / Mobile are required', 400, 'MISSING_FIELDS');
  }

  if (consentGranted !== 'true' && consentGranted !== true) {
    throw new AppError('Explicit consent is required to submit attendance', 400, 'CONSENT_REQUIRED');
  }

  if (!req.file) {
    throw new AppError('Live selfie capture is required', 400, 'SELFIE_REQUIRED');
  }

  const tokenHash = hashToken(token);
  const qrDoc = await QRToken.findOne({ tokenHash });

  if (!qrDoc || qrDoc.isRevoked || new Date(qrDoc.expiresAt) <= new Date()) {
    await recordAudit({
      action: 'SUSPICIOUS_QR_ATTEMPT',
      entityType: 'QRToken',
      reason: 'Expired, revoked, or unknown QR token submitted',
      after: { identifier },
      req,
    });
    throw new AppError('QR code is invalid or expired. Scan the latest QR code.', 400, 'QR_EXPIRED');
  }

  const meeting = await Meeting.findById(qrDoc.meetingId);
  if (!meeting || !meeting.isAttendanceActive || meeting.status === 'cancelled' || meeting.status === 'completed') {
    throw new AppError('Attendance window is closed for this meeting', 400, 'ATTENDANCE_CLOSED');
  }

  const now = new Date();
  if (now < new Date(meeting.qrOpenTime) || now > new Date(meeting.qrCloseTime)) {
    await recordAudit({
      action: 'OUTSIDE_WINDOW_ATTEMPT',
      entityType: 'Meeting',
      entityId: meeting._id,
      reason: 'Check-in attempted outside configured QR window',
      after: { identifier },
      req,
    });
    throw new AppError('Check-in is outside the configured meeting time window', 400, 'OUTSIDE_TIME_WINDOW');
  }

  const normalizedId = identifier.trim();
  const member = await Member.findOne({
    organizationId: meeting.organizationId,
    $or: [{ memberId: normalizedId.toUpperCase() }, { mobile: normalizedId }],
  });

  if (!member) {
    throw new AppError('No member found with this Member ID or Mobile number', 404, 'MEMBER_NOT_FOUND');
  }
  if (member.status !== 'active') {
    throw new AppError('Member account is not active', 403, 'MEMBER_INACTIVE');
  }

  const invitation = await Invitation.findOne({
    meetingId: meeting._id,
    memberId: member._id,
    status: { $ne: 'cancelled' },
  });
  if (!invitation) {
    throw new AppError('You are not on the invitation list for this meeting', 403, 'NOT_INVITED');
  }

  // Prevent replay of one-time token or duplicate attendance
  if (qrDoc.oneTimeUse && qrDoc.usedByMembers.some((id) => id.equals(member._id))) {
    throw new AppError('This QR token has already been used by you', 409, 'QR_REPLAY_BLOCKED');
  }

  const existingAttendance = await Attendance.findOne({
    meetingId: meeting._id,
    memberId: member._id,
  });
  if (existingAttendance && existingAttendance.status !== 'absent') {
    throw new AppError('Attendance has already been submitted for this meeting', 409, 'DUPLICATE_ATTENDANCE');
  }

  // Save private selfie & consent record
  const storedSelfie = await savePrivateSelfie({
    buffer: req.file.buffer,
    meetingId: meeting._id.toString(),
    attendeeKey: member._id.toString(),
  });

  const consent = await ConsentRecord.create({
    memberId: member._id,
    meetingId: meeting._id,
    consentType: 'selfie_verification',
    granted: true,
    consentText: 'Member consented to live selfie capture for meeting attendance verification.',
    ipAddress: req.ip || '',
  });

  // Optional GPS risk signal
  const suspiciousFlags = [];
  const locationSignal = { lat: null, lng: null, distanceMeters: null, withinVenueRadius: null };
  if (lat !== undefined && lng !== undefined && lat !== '' && lng !== '') {
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!Number.isNaN(parsedLat) && !Number.isNaN(parsedLng)) {
      locationSignal.lat = parsedLat;
      locationSignal.lng = parsedLng;
      if (meeting.venueLocation?.lat != null && meeting.venueLocation?.lng != null) {
        const dist = haversineDistanceMeters(
          parsedLat,
          parsedLng,
          meeting.venueLocation.lat,
          meeting.venueLocation.lng
        );
        locationSignal.distanceMeters = dist;
        locationSignal.withinVenueRadius = dist <= (meeting.venueLocation.radiusMeters || 250);
        if (!locationSignal.withinVenueRadius) {
          suspiciousFlags.push(`Outside venue radius (${dist}m)`);
        }
      }
    }
  }

  const graceDeadline = new Date(
    new Date(meeting.startTime).getTime() + (meeting.gracePeriodMinutes || 15) * 60 * 1000
  );
  const isLate = now > graceDeadline;
  if (isLate) {
    suspiciousFlags.push('Arrived after grace period');
  }

  // New selfie check-ins enter pending_verification so admin can verify selfie, or auto-mark late/present on approval
  const attendance = existingAttendance
    ? Object.assign(existingAttendance, {
        status: 'pending_verification',
        checkInTime: now,
        qrTokenId: qrDoc._id,
        selfieKey: storedSelfie.selfieKey,
        selfieStorageProvider: storedSelfie.provider,
        consentId: consent._id,
        locationSignal,
        webauthnVerified: webauthnVerified === 'true' || webauthnVerified === true,
        suspiciousFlags,
      })
    : new Attendance({
        meetingId: meeting._id,
        organizationId: meeting.organizationId,
        memberId: member._id,
        attendeeType: 'member',
        status: 'pending_verification',
        checkInTime: now,
        qrTokenId: qrDoc._id,
        selfieKey: storedSelfie.selfieKey,
        selfieStorageProvider: storedSelfie.provider,
        consentId: consent._id,
        locationSignal,
        webauthnVerified: webauthnVerified === 'true' || webauthnVerified === true,
        suspiciousFlags,
      });

  await attendance.save();

  qrDoc.usedByMembers.push(member._id);
  if (qrDoc.oneTimeUse) {
    qrDoc.isRevoked = true;
  }
  await qrDoc.save();

  emitMeetingAttendanceUpdate(meeting._id, {
    type: 'CHECK_IN_SUBMITTED',
    meetingId: meeting._id.toString(),
    memberId: member._id.toString(),
    status: attendance.status,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Attendance submitted and awaiting selfie verification',
    data: {
      attendanceId: attendance._id,
      status: attendance.status,
      checkInTime: attendance.checkInTime,
      memberName: member.fullName,
      meetingTitle: meeting.title,
    },
  });
});

const getLiveAttendance = asyncHandler(async (req, res) => {
  const { meetingId } = req.params;
  const { search = '', status = 'all', sort = 'desc' } = req.query;

  const meeting = await Meeting.findById(meetingId)
    .populate('organizationId', 'name code')
    .lean();
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  const [invitations, records] = await Promise.all([
    Invitation.find({ meetingId, status: { $ne: 'cancelled' } }).lean(),
    Attendance.find({ meetingId })
      .populate('memberId', 'memberId fullName email mobile status')
      .sort({ checkInTime: sort === 'asc' ? 1 : -1, createdAt: -1 })
      .lean(),
  ]);

  const counters = {
    totalInvited: invitations.length,
    present: 0,
    late: 0,
    absent: 0,
    pendingVerification: 0,
    rejected: 0,
    excused: 0,
    guests: 0,
  };

  records.forEach((r) => {
    if (r.attendeeType === 'guest') {
      counters.guests += 1;
      return;
    }
    if (r.status === 'present') counters.present += 1;
    else if (r.status === 'late') counters.late += 1;
    else if (r.status === 'absent') counters.absent += 1;
    else if (r.status === 'pending_verification') counters.pendingVerification += 1;
    else if (r.status === 'rejected') counters.rejected += 1;
    else if (r.status === 'excused') counters.excused += 1;
  });

  const q = search.trim().toLowerCase();
  const filtered = records
    .filter((r) => (status === 'all' ? true : r.status === status))
    .filter((r) => {
      if (!q) return true;
      const name = (r.memberId?.fullName || r.guestDetails?.fullName || '').toLowerCase();
      const mobile = (r.memberId?.mobile || r.guestDetails?.mobile || '').toLowerCase();
      const memId = (r.memberId?.memberId || '').toLowerCase();
      return name.includes(q) || mobile.includes(q) || memId.includes(q);
    })
    .map((r) => {
      const signed = r.selfieKey ? createSignedSelfieParams(r._id.toString()) : null;
      return {
        ...r,
        id: r._id,
        selfieUrl: signed
          ? `/api/v1/attendance/selfies/${r._id}?exp=${signed.exp}&sig=${signed.sig}`
          : null,
      };
    });

  return sendSuccess(res, {
    message: 'Live attendance retrieved',
    data: {
      meeting: { ...meeting, id: meeting._id },
      counters,
      records: filtered,
    },
  });
});

const getSelfieImage = asyncHandler(async (req, res) => {
  const { attendanceId } = req.params;
  const { exp, sig } = req.query;

  const isSignedValid = verifySignedSelfieParams(attendanceId, exp, sig);
  if (!isSignedValid && !req.user) {
    throw new AppError('Unauthorized access to private selfie', 401, 'UNAUTHORIZED');
  }

  const attendance = await Attendance.findById(attendanceId).lean();
  if (!attendance || !attendance.selfieKey) {
    throw new AppError('Selfie not found', 404, 'SELFIE_NOT_FOUND');
  }

  const filePath = readPrivateSelfie(attendance.selfieKey);
  res.setHeader('Cache-Control', 'private, max-age=120');
  return res.sendFile(filePath);
});

const reviewAttendance = asyncHandler(async (req, res) => {
  const { attendanceId } = req.params;
  const { decision, remarks = '' } = req.body; // 'approve' | 'reject'

  const attendance = await Attendance.findById(attendanceId);
  if (!attendance) {
    throw new AppError('Attendance record not found', 404, 'ATTENDANCE_NOT_FOUND');
  }

  const meeting = await Meeting.findById(attendance.meetingId).lean();
  const before = { status: attendance.status };

  if (decision === 'approve') {
    const graceDeadline = meeting
      ? new Date(new Date(meeting.startTime).getTime() + (meeting.gracePeriodMinutes || 15) * 60 * 1000)
      : null;
    const checkTime = attendance.checkInTime || new Date();
    attendance.status = graceDeadline && checkTime > graceDeadline ? 'late' : 'present';
  } else if (decision === 'reject') {
    attendance.status = 'rejected';
    attendance.rejectionRemarks = remarks;
  } else {
    throw new AppError('Decision must be approve or reject', 400, 'INVALID_DECISION');
  }

  attendance.reviewedBy = req.user._id;
  attendance.reviewedAt = new Date();
  await attendance.save();

  if (attendance.memberId) {
    await recalculateMemberSummary(attendance.memberId, attendance.organizationId);
  }

  await recordAudit({
    actorId: req.user._id,
    action: decision === 'approve' ? 'ATTENDANCE_APPROVED' : 'ATTENDANCE_REJECTED',
    entityType: 'Attendance',
    entityId: attendance._id,
    reason: remarks,
    before,
    after: { status: attendance.status },
    req,
  });

  emitMeetingAttendanceUpdate(attendance.meetingId, {
    type: 'ATTENDANCE_REVIEWED',
    attendanceId: attendance._id.toString(),
    status: attendance.status,
  });

  return sendSuccess(res, {
    message: `Attendance ${decision}d`,
    data: { attendance },
  });
});

const manualMarkAttendance = asyncHandler(async (req, res) => {
  const { meetingId } = req.params;
  const { memberId, status, reason } = req.body;

  if (!reason || reason.trim().length < 3) {
    throw new AppError('Admin reason is required for manual attendance changes', 400, 'REASON_REQUIRED');
  }
  if (!['present', 'late', 'absent', 'excused'].includes(status)) {
    throw new AppError('Invalid attendance status', 400, 'INVALID_STATUS');
  }

  const meeting = await Meeting.findById(meetingId);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  const existing = await Attendance.findOne({ meetingId, memberId });
  const before = existing ? { status: existing.status } : null;

  const attendance = existing
    ? Object.assign(existing, {
        status,
        checkInTime: existing.checkInTime || new Date(),
        isManualOverride: true,
        manualReason: reason.trim(),
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
      })
    : new Attendance({
        meetingId,
        organizationId: meeting.organizationId,
        memberId,
        attendeeType: 'member',
        status,
        checkInTime: new Date(),
        isManualOverride: true,
        manualReason: reason.trim(),
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
      });

  await attendance.save();
  await recalculateMemberSummary(memberId, meeting.organizationId);

  await recordAudit({
    actorId: req.user._id,
    action: 'ATTENDANCE_MANUAL_OVERRIDE',
    entityType: 'Attendance',
    entityId: attendance._id,
    reason: reason.trim(),
    before,
    after: { status },
    req,
  });

  emitMeetingAttendanceUpdate(meetingId, {
    type: 'MANUAL_OVERRIDE',
    memberId,
    status,
  });

  return sendSuccess(res, {
    message: `Attendance manually marked as ${status}`,
    data: { attendance },
  });
});

const guestCheckIn = asyncHandler(async (req, res) => {
  const { meetingId } = req.params;
  const { fullName, mobile, email = '', purpose = '' } = req.body;

  const meeting = await Meeting.findById(meetingId);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  const attendance = await Attendance.create({
    meetingId,
    organizationId: meeting.organizationId,
    memberId: null,
    attendeeType: 'guest',
    guestDetails: { fullName, mobile, email, purpose },
    status: 'present',
    checkInTime: new Date(),
    isManualOverride: true,
    manualReason: 'Guest check-in by admin',
    reviewedBy: req.user._id,
    reviewedAt: new Date(),
  });

  emitMeetingAttendanceUpdate(meetingId, {
    type: 'GUEST_CHECK_IN',
    attendanceId: attendance._id.toString(),
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Guest attendee checked in',
    data: { attendance },
  });
});

module.exports = {
  startOrRotateQR,
  stopAttendance,
  verifyQRTokenPublic,
  submitQRCheckIn,
  getLiveAttendance,
  getSelfieImage,
  reviewAttendance,
  manualMarkAttendance,
  guestCheckIn,
};
