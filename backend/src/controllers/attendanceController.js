const QRCode = require('qrcode');
const Meeting = require('../models/Meeting');
const Invitation = require('../models/Invitation');
const Member = require('../models/Member');
const GuestAttendee = require('../models/GuestAttendee');
const QRToken = require('../models/QRToken');
const Attendance = require('../models/Attendance');
const ConsentRecord = require('../models/ConsentRecord');
const FaceProfile = require('../models/FaceProfile');
const FaceVerificationLog = require('../models/FaceVerificationLog');
const LivenessChallenge = require('../models/LivenessChallenge');
const { faceSettings } = require('../config/faceConfig');
const { decryptEmbedding } = require('../services/biometricCryptoService');
const faceRecognitionService = require('../services/faceRecognitionService');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { generateSecureToken, hashToken } = require('../utils/crypto');
const { recordAudit } = require('../services/auditService');
const {
  saveSelfieBuffer,
  createSignedSelfiePath,
  verifySignedSelfieAccess,
} = require('../services/selfieStorageService');
const { recalculateMemberSummary } = require('../services/attendanceSummaryService');
const { emitMeetingAttendanceUpdate } = require('../sockets/socketServer');

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function parseMeetingStartDateTime(meeting) {
  const datePart = new Date(meeting.meetingDate).toISOString().split('T')[0];
  return new Date(`${datePart}T${meeting.startTime}:00`);
}

function isWithinQrWindow(meeting, now = new Date()) {
  if (meeting.qrOpenTime && now < new Date(meeting.qrOpenTime)) return false;
  if (meeting.qrCloseTime && now > new Date(meeting.qrCloseTime)) return false;
  return true;
}

const startOrRotateQR = asyncHandler(async (req, res) => {
  const { meetingId } = req.params;
  const validitySeconds = Math.min(
    900,
    Math.max(30, Number(req.body.validitySeconds) || 120)
  );
  const oneTimeUse = Boolean(req.body.oneTimeUse);
  const enforceLocation = req.body.enforceLocation;
  const lat = req.body.lat;
  const lng = req.body.lng;
  const radiusMeters = req.body.radiusMeters;

  const meeting = await Meeting.findById(meetingId);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }
  if (meeting.status === 'cancelled' || meeting.status === 'completed') {
    throw new AppError(
      `Cannot generate QR code for a ${meeting.status} meeting`,
      400,
      'INVALID_MEETING_STATUS'
    );
  }

  if (enforceLocation === true) {
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    const parsedRadius = Math.min(10000, Math.max(20, Number(radiusMeters) || 250));
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      throw new AppError(
        'Valid venue latitude and longitude are required when GPS geofencing is enabled',
        400,
        'VENUE_COORDINATES_REQUIRED'
      );
    }
    meeting.requireLocationSignal = true;
    meeting.venueCoordinates = {
      lat: parsedLat,
      lng: parsedLng,
      radiusMeters: parsedRadius,
    };
  } else if (enforceLocation === false) {
    meeting.requireLocationSignal = false;
  }

  // Revoke any previously active QR tokens for this meeting
  await QRToken.updateMany(
    { meetingId: meeting._id, isRevoked: false },
    { $set: { isRevoked: true } }
  );

  const rawToken = generateSecureToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + validitySeconds * 1000);

  await QRToken.create({
    meetingId: meeting._id,
    tokenHash,
    expiresAt,
    oneTimeUse,
    createdBy: req.user._id,
  });

  meeting.isAttendanceActive = true;
  if (meeting.status === 'scheduled' || meeting.status === 'draft') {
    meeting.status = 'active';
  }
  meeting.qrValiditySeconds = validitySeconds;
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
    entityType: 'Meeting',
    entityId: meeting._id,
    after: { validitySeconds, expiresAt, oneTimeUse },
    req,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Dynamic QR code generated',
    data: {
      meetingId: meeting._id,
      qrDataUrl,
      checkInUrl,
      expiresAt,
      validitySeconds,
      oneTimeUse,
    },
  });
});

const stopAttendance = asyncHandler(async (req, res) => {
  const { meetingId } = req.params;
  const meeting = await Meeting.findById(meetingId);
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  await QRToken.updateMany(
    { meetingId: meeting._id, isRevoked: false },
    { $set: { isRevoked: true } }
  );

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

// Public / Mobile Check-in: Verify QR Token before selfie capture
const verifyQRToken = asyncHandler(async (req, res) => {
  const rawToken = String(req.query.token || '').trim();
  if (!rawToken) {
    throw new AppError('QR token is required', 400, 'TOKEN_REQUIRED');
  }

  const tokenHash = hashToken(rawToken);
  const qrDoc = await QRToken.findOne({ tokenHash }).populate({
    path: 'meetingId',
    populate: { path: 'organizationId', select: 'name code' },
  });

  if (!qrDoc || !qrDoc.meetingId) {
    await recordAudit({
      action: 'QR_SUSPICIOUS_ATTEMPT',
      entityType: 'QRToken',
      reason: 'Unknown QR token presented',
      req,
    });
    throw new AppError('Invalid QR code', 400, 'INVALID_QR_TOKEN');
  }

  if (qrDoc.isRevoked) {
    throw new AppError('This QR code has been rotated or revoked. Scan the latest QR.', 400, 'QR_REVOKED');
  }

  if (new Date(qrDoc.expiresAt) < new Date()) {
    throw new AppError('This QR code has expired. Please scan the refreshed QR.', 400, 'QR_EXPIRED');
  }

  const meeting = qrDoc.meetingId;
  if (!meeting.isAttendanceActive || meeting.status === 'cancelled' || meeting.status === 'completed') {
    throw new AppError('Attendance check-in is currently closed for this meeting', 400, 'ATTENDANCE_CLOSED');
  }

  if (!isWithinQrWindow(meeting)) {
    throw new AppError('Check-in is outside the configured meeting QR time window', 400, 'OUTSIDE_TIME_WINDOW');
  }

  return sendSuccess(res, {
    message: 'QR token is valid',
    data: {
      meeting: {
        id: meeting._id,
        title: meeting.title,
        venue: meeting.venue,
        meetingDate: meeting.meetingDate,
        startTime: meeting.startTime,
        endTime: meeting.endTime,
        requireLocationSignal: meeting.requireLocationSignal,
        requireFaceVerification: Boolean(meeting.requireFaceVerification),
        requireLiveness: Boolean(meeting.requireLiveness),
        radiusMeters: meeting.venueCoordinates?.radiusMeters || 250,
        organizationName: meeting.organizationId?.name || '',
      },
      expiresAt: qrDoc.expiresAt,
    },
  });
});

// Public / Mobile Check-in: Submit QR + Member ID/Mobile + Selfie + Consent
const submitCheckIn = asyncHandler(async (req, res) => {
  const {
    token,
    identifier,
    consentGiven,
    lat,
    lng,
    passkeyVerified,
    livenessSessionId,
    biometricDeclined,
    allowManualFallback,
  } = req.body;

  if (!token || !identifier) {
    throw new AppError('QR token and Member ID or mobile number are required', 400, 'VALIDATION_ERROR');
  }

  const hasConsent = consentGiven === true || consentGiven === 'true';
  if (!hasConsent) {
    throw new AppError('Explicit consent is required to submit attendance selfie', 400, 'CONSENT_REQUIRED');
  }

  if (!req.file) {
    throw new AppError('Live selfie image is required for verification', 400, 'SELFIE_REQUIRED');
  }

  const tokenHash = hashToken(String(token).trim());
  const qrDoc = await QRToken.findOne({ tokenHash });
  if (!qrDoc) {
    await recordAudit({
      action: 'QR_SUSPICIOUS_ATTEMPT',
      entityType: 'QRToken',
      reason: 'Invalid QR token on check-in',
      after: { identifier },
      req,
    });
    throw new AppError('Invalid QR token', 400, 'INVALID_QR_TOKEN');
  }

  if (qrDoc.isRevoked || new Date(qrDoc.expiresAt) < new Date()) {
    await recordAudit({
      action: 'QR_SUSPICIOUS_ATTEMPT',
      entityType: 'QRToken',
      entityId: qrDoc._id,
      reason: qrDoc.isRevoked ? 'Revoked QR replay attempt' : 'Expired QR attempt',
      after: { identifier },
      req,
    });
    throw new AppError('QR code has expired or been rotated. Scan the latest QR.', 400, 'QR_EXPIRED');
  }

  const normalizedId = String(identifier).trim();
  if (qrDoc.oneTimeUse && qrDoc.usedByIdentifiers.length > 0) {
    await recordAudit({
      action: 'QR_REPLAY_BLOCKED',
      entityType: 'QRToken',
      entityId: qrDoc._id,
      reason: 'One-time QR token replay attempted',
      after: { identifier: normalizedId },
      req,
    });
    throw new AppError('This one-time QR token has already been used', 409, 'QR_REPLAY_BLOCKED');
  }

  const meeting = await Meeting.findById(qrDoc.meetingId);
  if (!meeting || !meeting.isAttendanceActive || meeting.status === 'cancelled' || meeting.status === 'completed') {
    throw new AppError('Meeting attendance is not active', 400, 'ATTENDANCE_CLOSED');
  }

  if (!isWithinQrWindow(meeting)) {
    throw new AppError('Outside meeting QR attendance window', 400, 'OUTSIDE_TIME_WINDOW');
  }

  // Locate member within the meeting's organization by Member ID or Mobile
  const member = await Member.findOne({
    organizationId: meeting.organizationId,
    $or: [{ memberId: normalizedId.toUpperCase() }, { mobile: normalizedId }],
  });

  if (!member) {
    throw new AppError(
      'Member not found in this organization. Verify your Member ID or mobile number.',
      404,
      'MEMBER_NOT_FOUND'
    );
  }

  if (member.status !== 'active') {
    throw new AppError('Your membership is currently inactive', 403, 'MEMBER_INACTIVE');
  }

  const existingAttendance = await Attendance.findOne({
    meetingId: meeting._id,
    memberId: member._id,
  });

  if (existingAttendance) {
    throw new AppError(
      `Attendance has already been recorded for ${member.fullName} (${existingAttendance.status})`,
      409,
      'DUPLICATE_ATTENDANCE'
    );
  }

  // Compute late status against meeting start + grace period
  const now = new Date();
  const startDt = parseMeetingStartDateTime(meeting);
  const graceDeadline = new Date(startDt.getTime() + (meeting.gracePeriodMinutes || 0) * 60000);
  const isLate = !Number.isNaN(startDt.getTime()) && now > graceDeadline;

  // GPS Geofence / Risk Signal Verification
  const gpsSignal = { lat: null, lng: null, distanceMeters: null, withinVenue: null };
  let suspiciousFlag = false;
  let suspiciousReason = '';

  const hasValidVenueCoords =
    meeting.venueCoordinates?.lat !== null &&
    meeting.venueCoordinates?.lat !== undefined &&
    meeting.venueCoordinates?.lng !== null &&
    meeting.venueCoordinates?.lng !== undefined;

  const parsedLat = lat !== undefined && lat !== '' ? Number(lat) : NaN;
  const parsedLng = lng !== undefined && lng !== '' ? Number(lng) : NaN;
  const hasUserCoords = Number.isFinite(parsedLat) && Number.isFinite(parsedLng);

  if (meeting.requireLocationSignal && hasValidVenueCoords && !hasUserCoords) {
    throw new AppError(
      'GPS location is required for this meeting. Please enable location access and try again.',
      400,
      'LOCATION_REQUIRED'
    );
  }

  if (hasUserCoords) {
    gpsSignal.lat = parsedLat;
    gpsSignal.lng = parsedLng;
    if (hasValidVenueCoords) {
      const dist = haversineMeters(
        parsedLat,
        parsedLng,
        meeting.venueCoordinates.lat,
        meeting.venueCoordinates.lng
      );
      const allowedRadius = meeting.venueCoordinates.radiusMeters || 250;
      gpsSignal.distanceMeters = dist;
      gpsSignal.withinVenue = dist <= allowedRadius;

      if (!gpsSignal.withinVenue) {
        if (meeting.requireLocationSignal) {
          await recordAudit({
            action: 'QR_OUT_OF_RANGE_BLOCKED',
            entityType: 'Meeting',
            entityId: meeting._id,
            reason: `Member ${member.memberId} attempted check-in ${dist}m from venue (limit ${allowedRadius}m)`,
            after: { memberId: member.memberId, distanceMeters: dist, allowedRadius },
            req,
          });
          throw new AppError(
            `Out of range: You are ${dist}m away from the meeting venue (allowed border radius: ${allowedRadius}m).`,
            403,
            'OUT_OF_RANGE'
          );
        }
        suspiciousFlag = true;
        suspiciousReason = `Location signal ${dist}m from venue`;
      }
    }
  }

  // Save selfie to private storage
  const selfieStorageKey = saveSelfieBuffer({
    buffer: req.file.buffer,
    mimeType: req.file.mimetype,
    meetingId: meeting._id,
    identifier: member.memberId,
  });

  await ConsentRecord.create({
    memberId: member._id,
    consentType: 'selfie_verification',
    granted: true,
    ipAddress: req.ip || '',
    contextRef: `meeting:${meeting._id}`,
  });

  if (gpsSignal.lat !== null) {
    await ConsentRecord.create({
      memberId: member._id,
      consentType: 'gps_risk_signal',
      granted: true,
      ipAddress: req.ip || '',
      contextRef: `meeting:${meeting._id}`,
    });
  }

  const invitation = await Invitation.findOne({
    meetingId: meeting._id,
    memberId: member._id,
  }).lean();
  const isInvited = Boolean(invitation);

  const profile = await FaceProfile.findOne({ memberId: member._id }).select('+encryptedEmbeddings');
  const hasEnrolledFace = Boolean(
    profile &&
      profile.enrollmentStatus === 'enrolled' &&
      profile.consentGiven &&
      profile.encryptedEmbeddings?.length > 0
  );

  const declinedBiometrics = biometricDeclined === true || biometricDeclined === 'true';
  const shouldRunFaceCheck =
    faceSettings.enabled &&
    !declinedBiometrics &&
    (Boolean(meeting.requireFaceVerification) ||
      Boolean(livenessSessionId) ||
      (isInvited && hasEnrolledFace));

  let initialStatus = 'pending_verification';
  let verificationMethod =
    declinedBiometrics
      ? 'qr_biometric_declined_manual'
      : passkeyVerified === true || passkeyVerified === 'true'
      ? 'qr_selfie_passkey'
      : 'qr_selfie';

  let faceCheckSummary = null;

  if (shouldRunFaceCheck) {
    verificationMethod = 'qr_face_liveness';

    let livenessResult = 'NOT_CHECKED';
    if (livenessSessionId) {
      const ch = await LivenessChallenge.findOne({ sessionId: livenessSessionId }).lean();
      if (ch && ch.memberId.toString() === member._id.toString()) {
        livenessResult = ch.livenessResult;
      }
    }

    if (!hasEnrolledFace) {
      faceCheckSummary = {
        faceResult: 'ENROLLMENT_REQUIRED',
        livenessResult,
        similarityScore: null,
        thresholdUsed: faceSettings.matchThreshold,
        antispoofScore: null,
        humanLivenessScore: null,
        processingTimeMs: 0,
        reason: 'Member has no enrolled face profile; routed to manual verification',
      };
    } else {
      const storedEmbeddings = profile.encryptedEmbeddings.map((item) => decryptEmbedding(item));
      const match = await faceRecognitionService.verifyOneToOne({
        imageBuffer: req.file.buffer,
        mimeType: req.file.mimetype,
        storedEmbeddings,
        threshold: faceSettings.matchThreshold,
      });

      faceCheckSummary = {
        ...match,
        livenessResult,
      };

      const livenessOk = !meeting.requireLiveness || livenessResult === 'PASSED';
      if (isInvited && match.faceResult === 'VERIFIED' && livenessOk) {
        initialStatus = isLate ? 'late' : 'present';
        profile.lastVerifiedAt = new Date();
        await profile.save();
      } else if (!isInvited && match.faceResult === 'VERIFIED') {
        suspiciousFlag = true;
        suspiciousReason = suspiciousReason
          ? `${suspiciousReason}; Uninvited walk-in requires admin approval`
          : 'Uninvited walk-in check-in requires admin approval';
      } else if (
        ['NO_MATCH', 'NO_FACE_DETECTED', 'MULTIPLE_FACES', 'LOW_IMAGE_QUALITY'].includes(match.faceResult) &&
        !(allowManualFallback === true || allowManualFallback === 'true')
      ) {
        // Log attempt and let member retry or exit before locking attendance
        await FaceVerificationLog.create({
          memberId: member._id,
          userId: member.userId || null,
          organizationId: meeting.organizationId,
          meetingId: meeting._id,
          faceResult: match.faceResult,
          livenessResult,
          similarityScore: match.similarityScore,
          thresholdUsed: match.thresholdUsed,
          antispoofScore: match.antispoofScore,
          humanLivenessScore: match.humanLivenessScore,
          processingTimeMs: match.processingTimeMs,
          reviewStatus: 'pending_manual_review',
          remarks: match.reason,
        });

        return sendSuccess(res, {
          statusCode: 200,
          message: match.reason || 'Face did not match. Please try again.',
          data: {
            canRetry: true,
            attendance: null,
            faceResult: match.faceResult,
            livenessResult,
            similarityScore: match.similarityScore,
          },
        });
      } else if (match.faceResult !== 'VERIFIED') {
        suspiciousFlag = true;
        suspiciousReason = suspiciousReason
          ? `${suspiciousReason}; Face: ${match.faceResult}`
          : `Face verification: ${match.faceResult}`;
      }
    }
  }

  let attendance;
  try {
    attendance = await Attendance.create({
      meetingId: meeting._id,
      organizationId: meeting.organizationId,
      memberId: member._id,
      attendeeType: 'member',
      status: initialStatus,
      checkInTime: now,
      isLate,
      verificationMethod,
      selfieStorageKey,
      selfieMimeType: req.file.mimetype,
      consentGiven: true,
      gpsSignal,
      suspiciousFlag,
      suspiciousReason,
      qrTokenId: qrDoc._id,
    });
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError(
        `Attendance has already been recorded for ${member.fullName}`,
        409,
        'DUPLICATE_ATTENDANCE'
      );
    }
    throw err;
  }

  if (faceCheckSummary) {
    await FaceVerificationLog.create({
      memberId: member._id,
      userId: member.userId || null,
      organizationId: meeting.organizationId,
      meetingId: meeting._id,
      attendanceId: attendance._id,
      faceResult: faceCheckSummary.faceResult,
      livenessResult: faceCheckSummary.livenessResult,
      similarityScore: faceCheckSummary.similarityScore,
      thresholdUsed: faceCheckSummary.thresholdUsed,
      antispoofScore: faceCheckSummary.antispoofScore,
      humanLivenessScore: faceCheckSummary.humanLivenessScore,
      processingTimeMs: faceCheckSummary.processingTimeMs,
      reviewStatus:
        initialStatus === 'present' || initialStatus === 'late'
          ? 'auto_approved'
          : 'pending_manual_review',
      remarks: faceCheckSummary.reason,
    });
  }

  if (initialStatus === 'present' || initialStatus === 'late') {
    await recalculateMemberSummary(member._id, meeting.organizationId);
  }

  // Mark token usage
  await QRToken.updateOne(
    { _id: qrDoc._id },
    { $addToSet: { usedByIdentifiers: member.memberId } }
  );

  const populated = await Attendance.findById(attendance._id)
    .populate('memberId', 'memberId fullName email mobile')
    .lean();

  emitMeetingAttendanceUpdate(meeting._id.toString(), 'attendance:updated', {
    action: 'check_in',
    attendance: {
      ...populated,
      id: populated._id,
      selfieUrl: createSignedSelfiePath(populated.selfieStorageKey),
    },
  });

  return sendSuccess(res, {
    statusCode: 201,
    message:
      initialStatus === 'present' || initialStatus === 'late'
        ? 'Attendance verified and recorded automatically'
        : 'Attendance submitted and awaiting admin verification',
    data: {
      attendance: {
        id: attendance._id,
        status: attendance.status,
        checkInTime: attendance.checkInTime,
        isLate: attendance.isLate,
        memberName: member.fullName,
        memberId: member.memberId,
        faceResult: faceCheckSummary?.faceResult || null,
        livenessResult: faceCheckSummary?.livenessResult || null,
      },
    },
  });
});

// Admin: Live Attendance Dashboard for a Meeting
const getMeetingLiveAttendance = asyncHandler(async (req, res) => {
  const { meetingId } = req.params;
  const { status = 'all', search = '' } = req.query;

  const meeting = await Meeting.findById(meetingId)
    .populate('organizationId', 'name code')
    .lean();
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }

  const [invitedCount, allRecords] = await Promise.all([
    Invitation.countDocuments({ meetingId: meeting._id }),
    Attendance.find({ meetingId: meeting._id })
      .populate('memberId', 'memberId fullName email mobile')
      .populate('guestId', 'fullName mobile purpose')
      .sort({ checkInTime: -1, createdAt: -1 })
      .lean(),
  ]);

  const counts = {
    totalInvited: invitedCount,
    totalPresent: 0,
    totalLate: 0,
    totalAbsent: 0,
    totalExcused: 0,
    pendingVerification: 0,
    rejected: 0,
    guestAttendees: 0,
  };

  allRecords.forEach((rec) => {
    if (rec.attendeeType === 'guest') {
      counts.guestAttendees += 1;
      return;
    }
    if (rec.status === 'present') counts.totalPresent += 1;
    else if (rec.status === 'late') {
      counts.totalPresent += 1;
      counts.totalLate += 1;
    } else if (rec.status === 'absent') counts.totalAbsent += 1;
    else if (rec.status === 'excused') counts.totalExcused += 1;
    else if (rec.status === 'pending_verification') counts.pendingVerification += 1;
    else if (rec.status === 'rejected') counts.rejected += 1;
  });

  let filtered = allRecords;
  if (status && status !== 'all') {
    filtered = filtered.filter((r) => r.status === status);
  }
  if (search) {
    const q = String(search).trim().toLowerCase();
    filtered = filtered.filter((r) => {
      const name = (r.memberId?.fullName || r.guestName || '').toLowerCase();
      const mobile = (r.memberId?.mobile || r.guestMobile || '').toLowerCase();
      const memId = (r.memberId?.memberId || '').toLowerCase();
      return name.includes(q) || mobile.includes(q) || memId.includes(q);
    });
  }

  const items = filtered.map((r) => ({
    ...r,
    id: r._id,
    selfieUrl: r.selfieStorageKey ? createSignedSelfiePath(r.selfieStorageKey) : '',
  }));

  return sendSuccess(res, {
    message: 'Live attendance retrieved',
    data: {
      meeting: { ...meeting, id: meeting._id },
      counts,
      items,
    },
  });
});

// Admin: Approve or Reject Selfie Attendance
const reviewAttendance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { decision, remarks = '' } = req.body;

  if (!['approve', 'reject'].includes(decision)) {
    throw new AppError('Decision must be approve or reject', 400, 'VALIDATION_ERROR');
  }

  const attendance = await Attendance.findById(id);
  if (!attendance) {
    throw new AppError('Attendance record not found', 404, 'ATTENDANCE_NOT_FOUND');
  }

  const beforeStatus = attendance.status;
  if (decision === 'approve') {
    attendance.status = attendance.isLate ? 'late' : 'present';
  } else {
    attendance.status = 'rejected';
    attendance.rejectionRemarks = remarks;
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
    before: { status: beforeStatus },
    after: { status: attendance.status },
    req,
  });

  emitMeetingAttendanceUpdate(attendance.meetingId.toString(), 'attendance:updated', {
    action: 'reviewed',
    attendanceId: attendance._id,
    status: attendance.status,
  });

  return sendSuccess(res, {
    message: `Attendance ${decision === 'approve' ? 'approved' : 'rejected'}`,
    data: { attendance: { ...attendance.toObject(), id: attendance._id } },
  });
});

// Admin: Manual Mark Present / Absent / Late / Excused (requires reason)
const manualMarkAttendance = asyncHandler(async (req, res) => {
  const { meetingId, memberId, status, reason } = req.body;

  if (!meetingId || !memberId || !['present', 'late', 'absent', 'excused'].includes(status)) {
    throw new AppError('meetingId, memberId, and valid status are required', 400, 'VALIDATION_ERROR');
  }
  if (!reason || String(reason).trim().length < 3) {
    throw new AppError('An admin reason (min 3 characters) is required for manual attendance changes', 400, 'REASON_REQUIRED');
  }

  const meeting = await Meeting.findById(meetingId).lean();
  if (!meeting) {
    throw new AppError('Meeting not found', 404, 'MEETING_NOT_FOUND');
  }
  if (meeting.status === 'completed' || meeting.status === 'cancelled') {
    throw new AppError(
      `Manual attendance is locked because this meeting is ${meeting.status}`,
      400,
      'MEETING_CLOSED'
    );
  }

  const member = await Member.findById(memberId).lean();
  if (!member) {
    throw new AppError('Member not found', 404, 'MEMBER_NOT_FOUND');
  }

  let attendance = await Attendance.findOne({ meetingId, memberId });
  const before = attendance ? { status: attendance.status } : null;

  if (!attendance) {
    attendance = new Attendance({
      meetingId,
      organizationId: meeting.organizationId,
      memberId,
      attendeeType: 'member',
      checkInTime: status === 'present' || status === 'late' ? new Date() : null,
      verificationMethod: 'manual_admin',
      consentGiven: false,
    });
  }

  attendance.status = status;
  attendance.isLate = status === 'late';
  if ((status === 'present' || status === 'late') && !attendance.checkInTime) {
    attendance.checkInTime = new Date();
  }
  attendance.isManualOverride = true;
  attendance.manualReason = reason.trim();
  attendance.reviewedBy = req.user._id;
  attendance.reviewedAt = new Date();
  await attendance.save();

  await recalculateMemberSummary(memberId, meeting.organizationId);

  await recordAudit({
    actorId: req.user._id,
    action: 'ATTENDANCE_MANUAL_CHANGE',
    entityType: 'Attendance',
    entityId: attendance._id,
    reason: reason.trim(),
    before,
    after: { status: attendance.status },
    req,
  });

  emitMeetingAttendanceUpdate(meetingId, 'attendance:updated', {
    action: 'manual_update',
    attendanceId: attendance._id,
    status: attendance.status,
  });

  return sendSuccess(res, {
    message: `Attendance manually marked as "${status}"`,
    data: { attendance: { ...attendance.toObject(), id: attendance._id } },
  });
});

// Admin: Serve Private Selfie via Signed URL
const getSignedSelfie = asyncHandler(async (req, res) => {
  const { key } = req.params;
  const { expires, sig } = req.query;
  const fullPath = verifySignedSelfieAccess(key, expires, sig);
  return res.sendFile(fullPath);
});

module.exports = {
  startOrRotateQR,
  stopAttendance,
  verifyQRToken,
  submitCheckIn,
  getMeetingLiveAttendance,
  reviewAttendance,
  manualMarkAttendance,
  getSignedSelfie,
};
