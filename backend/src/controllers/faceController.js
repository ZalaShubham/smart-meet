const Member = require('../models/Member');
const FaceProfile = require('../models/FaceProfile');
const FaceVerificationLog = require('../models/FaceVerificationLog');
const LivenessChallenge = require('../models/LivenessChallenge');
const Attendance = require('../models/Attendance');
const ConsentRecord = require('../models/ConsentRecord');
const { faceSettings } = require('../config/faceConfig');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { recordAudit } = require('../services/auditService');
const { encryptEmbedding, decryptEmbedding } = require('../services/biometricCryptoService');
const { createSignedSelfiePath } = require('../services/selfieStorageService');
const { recalculateMemberSummary } = require('../services/attendanceSummaryService');
const faceRecognitionService = require('../services/faceRecognitionService');
const livenessService = require('../services/livenessService');

async function resolveMemberForUser(user) {
  const member = await Member.findOne({
    $or: [{ userId: user._id }, { email: user.email }, { mobile: user.mobile }],
    status: 'active',
  });
  return member;
}

const getFaceStatus = asyncHandler(async (req, res) => {
  const member = await resolveMemberForUser(req.user);
  if (!member) {
    return sendSuccess(res, {
      message: 'No active organization membership linked to this account yet',
      data: {
        hasMemberProfile: false,
        enrollmentEnabled: faceSettings.enrollmentEnabled,
        enrollmentStatus: 'not_enrolled',
        sampleCount: 0,
        consentGiven: false,
      },
    });
  }

  const profile = await FaceProfile.findOne({ memberId: member._id }).lean();

  return sendSuccess(res, {
    message: 'Face enrollment status retrieved',
    data: {
      hasMemberProfile: true,
      memberId: member.memberId,
      memberName: member.fullName,
      enrollmentEnabled: faceSettings.enrollmentEnabled,
      enrollmentStatus: profile?.enrollmentStatus || 'not_enrolled',
      sampleCount: profile?.sampleCount || 0,
      modelVersion: profile?.modelVersion || faceSettings.modelVersion,
      consentGiven: Boolean(profile?.consentGiven),
      consentAt: profile?.consentAt || null,
      lastVerifiedAt: profile?.lastVerifiedAt || null,
      updatedAt: profile?.updatedAt || null,
    },
  });
});

const enrollFace = asyncHandler(async (req, res) => {
  if (!faceSettings.enabled || !faceSettings.enrollmentEnabled) {
    throw new AppError('Face enrollment is currently disabled', 403, 'FACE_ENROLLMENT_DISABLED');
  }

  const consentGiven = req.body.consentGiven === true || req.body.consentGiven === 'true';
  if (!consentGiven) {
    throw new AppError(
      'Explicit biometric consent is required before enrolling face templates',
      400,
      'CONSENT_REQUIRED'
    );
  }

  const member = await resolveMemberForUser(req.user);
  if (!member) {
    throw new AppError(
      'Please join an organization before enrolling your face profile',
      400,
      'MEMBER_PROFILE_REQUIRED'
    );
  }

  const files = req.files || [];
  if (files.length < 3 || files.length > 5) {
    throw new AppError(
      'Please capture between 3 and 5 clear face samples for enrollment',
      400,
      'INVALID_SAMPLE_COUNT'
    );
  }

  const encryptedTemplates = [];
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const analysis = await faceRecognitionService.extractSingleFaceFeatures(file.buffer, file.mimetype);
    if (analysis.status !== 'OK') {
      throw new AppError(
        `Sample ${i + 1}: ${analysis.reason}`,
        400,
        analysis.status
      );
    }
    encryptedTemplates.push(encryptEmbedding(analysis.embedding));
  }

  const existing = await FaceProfile.findOne({ memberId: member._id });
  const now = new Date();

  const profile = await FaceProfile.findOneAndUpdate(
    { memberId: member._id },
    {
      $set: {
        userId: req.user._id,
        organizationId: member.organizationId,
        encryptedEmbeddings: encryptedTemplates,
        sampleCount: encryptedTemplates.length,
        modelVersion: faceSettings.modelVersion,
        consentGiven: true,
        consentAt: now,
        consentWithdrawnAt: null,
        enrollmentStatus: 'enrolled',
      },
    },
    { upsert: true, new: true }
  );

  await ConsentRecord.create({
    userId: req.user._id,
    memberId: member._id,
    consentType: 'face_biometric_enrollment',
    granted: true,
    grantedAt: now,
    ipAddress: req.ip || '',
    contextRef: `face_profile:${profile._id}`,
  });

  await recordAudit({
    actorId: req.user._id,
    action: existing ? 'FACE_ENROLLMENT_UPDATED' : 'FACE_ENROLLED',
    entityType: 'FaceProfile',
    entityId: profile._id,
    after: {
      memberId: member.memberId,
      sampleCount: profile.sampleCount,
      modelVersion: profile.modelVersion,
    },
    req,
  });

  return sendSuccess(res, {
    statusCode: existing ? 200 : 201,
    message: `Face profile ${existing ? 'updated' : 'enrolled'} successfully with ${profile.sampleCount} encrypted templates`,
    data: {
      enrollmentStatus: profile.enrollmentStatus,
      sampleCount: profile.sampleCount,
      modelVersion: profile.modelVersion,
      consentAt: profile.consentAt,
    },
  });
});

const deleteFaceProfile = asyncHandler(async (req, res) => {
  const member = await resolveMemberForUser(req.user);
  if (!member) {
    throw new AppError('No linked member profile found', 404, 'MEMBER_NOT_FOUND');
  }

  const profile = await FaceProfile.findOne({ memberId: member._id });
  if (!profile) {
    throw new AppError('No face profile exists to delete', 404, 'PROFILE_NOT_FOUND');
  }

  const now = new Date();
  profile.encryptedEmbeddings = [];
  profile.sampleCount = 0;
  profile.consentGiven = false;
  profile.consentWithdrawnAt = now;
  profile.enrollmentStatus = 'deleted';
  await profile.save();

  await ConsentRecord.create({
    userId: req.user._id,
    memberId: member._id,
    consentType: 'face_biometric_enrollment',
    granted: false,
    revokedAt: now,
    ipAddress: req.ip || '',
    contextRef: `face_profile:${profile._id}:deleted`,
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'FACE_PROFILE_DELETED',
    entityType: 'FaceProfile',
    entityId: profile._id,
    reason: req.body?.reason || 'Member withdrew biometric consent and deleted templates',
    req,
  });

  return sendSuccess(res, {
    message: 'Biometric face templates deleted and consent withdrawn',
    data: {
      enrollmentStatus: 'deleted',
      sampleCount: 0,
    },
  });
});

const createChallenge = asyncHandler(async (req, res) => {
  if (!faceSettings.enabled || !faceSettings.livenessEnabled) {
    throw new AppError('Liveness detection is currently disabled', 403, 'LIVENESS_DISABLED');
  }

  const member = await resolveMemberForUser(req.user);
  if (!member) {
    throw new AppError('Please join an organization first', 400, 'MEMBER_PROFILE_REQUIRED');
  }

  const challenge = await livenessService.createLivenessChallenge({
    userId: req.user._id,
    memberId: member._id,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Liveness challenge created',
    data: challenge,
  });
});

const submitLiveness = asyncHandler(async (req, res) => {
  const { sessionId, nonce } = req.body;
  let frames = req.body.frames;
  if (typeof frames === 'string') {
    try {
      frames = JSON.parse(frames);
    } catch {
      throw new AppError('Invalid frame sequence payload', 400, 'VALIDATION_ERROR');
    }
  }

  if (!sessionId || !nonce) {
    throw new AppError('sessionId and nonce are required', 400, 'VALIDATION_ERROR');
  }

  const result = await livenessService.evaluateLivenessSubmission({
    sessionId,
    nonce,
    frames,
    keyframeBuffer: req.file?.buffer || null,
    keyframeMimeType: req.file?.mimetype || 'image/jpeg',
    userId: req.user._id,
    req,
  });

  return sendSuccess(res, {
    message: `Liveness evaluation: ${result.livenessResult}`,
    data: result,
  });
});

const verifyFace = asyncHandler(async (req, res) => {
  if (!faceSettings.enabled) {
    throw new AppError('Face recognition is currently disabled', 403, 'FACE_DISABLED');
  }

  const member = await resolveMemberForUser(req.user);
  if (!member) {
    throw new AppError('Please join an organization first', 400, 'MEMBER_PROFILE_REQUIRED');
  }

  const profile = await FaceProfile.findOne({ memberId: member._id }).select('+encryptedEmbeddings');
  if (
    !profile ||
    profile.enrollmentStatus !== 'enrolled' ||
    !profile.consentGiven ||
    !profile.encryptedEmbeddings?.length
  ) {
    await FaceVerificationLog.create({
      memberId: member._id,
      userId: req.user._id,
      organizationId: member.organizationId,
      meetingId: req.body.meetingId || null,
      faceResult: 'ENROLLMENT_REQUIRED',
      livenessResult: 'NOT_CHECKED',
      reviewStatus: 'pending_manual_review',
      remarks: 'Member has not enrolled a face profile',
    });

    return sendSuccess(res, {
      statusCode: 200,
      message: 'Face enrollment is required before 1:1 verification',
      data: {
        faceResult: 'ENROLLMENT_REQUIRED',
        livenessResult: 'NOT_CHECKED',
      },
    });
  }

  if (!req.file) {
    throw new AppError('Fresh camera image is required for face verification', 400, 'IMAGE_REQUIRED');
  }

  let livenessResult = 'NOT_CHECKED';
  let antispoofScore = null;
  let humanLivenessScore = null;

  if (req.body.livenessSessionId) {
    const challengeDoc = await LivenessChallenge.findOne({
      sessionId: req.body.livenessSessionId,
      userId: req.user._id,
    }).lean();
    if (challengeDoc) {
      livenessResult = challengeDoc.livenessResult;
      antispoofScore = challengeDoc.antispoofScore;
      humanLivenessScore = challengeDoc.humanLivenessScore;
    }
  }

  const storedEmbeddings = profile.encryptedEmbeddings.map((item) => decryptEmbedding(item));
  const matchResult = await faceRecognitionService.verifyOneToOne({
    imageBuffer: req.file.buffer,
    mimeType: req.file.mimetype,
    storedEmbeddings,
    threshold: faceSettings.matchThreshold,
  });

  if (antispoofScore === null) antispoofScore = matchResult.antispoofScore;
  if (humanLivenessScore === null) humanLivenessScore = matchResult.livenessScore;

  const reviewStatus =
    matchResult.faceResult === 'VERIFIED' &&
    (livenessResult === 'PASSED' || !faceSettings.livenessEnabled)
      ? 'auto_approved'
      : 'pending_manual_review';

  if (matchResult.faceResult === 'VERIFIED') {
    profile.lastVerifiedAt = new Date();
    await profile.save();
  }

  const log = await FaceVerificationLog.create({
    memberId: member._id,
    userId: req.user._id,
    organizationId: member.organizationId,
    meetingId: req.body.meetingId || null,
    faceResult: matchResult.faceResult,
    livenessResult,
    similarityScore: matchResult.similarityScore,
    thresholdUsed: matchResult.thresholdUsed,
    antispoofScore,
    humanLivenessScore,
    processingTimeMs: matchResult.processingTimeMs,
    reviewStatus,
    remarks: matchResult.reason,
  });

  await recordAudit({
    actorId: req.user._id,
    action: 'FACE_VERIFICATION_ATTEMPT',
    entityType: 'FaceVerificationLog',
    entityId: log._id,
    after: {
      memberId: member.memberId,
      faceResult: matchResult.faceResult,
      livenessResult,
      similarityScore: matchResult.similarityScore,
    },
    req,
  });

  return sendSuccess(res, {
    message: matchResult.reason,
    data: {
      verificationId: log._id,
      faceResult: matchResult.faceResult,
      livenessResult,
      similarityScore: matchResult.similarityScore,
      thresholdUsed: matchResult.thresholdUsed,
      antispoofScore,
      humanLivenessScore,
      processingTimeMs: matchResult.processingTimeMs,
      reviewStatus,
    },
  });
});

const getFaceVerificationHistory = asyncHandler(async (req, res) => {
  const { organizationId = 'all', reviewStatus = 'all', faceResult = 'all', page = 1, limit = 30 } = req.query;
  const pageNum = Math.max(1, Number(page));
  const limitNum = Math.min(100, Math.max(1, Number(limit)));

  const orgScope = organizationId !== 'all' ? { organizationId } : {};
  const logFilter = { ...orgScope };
  if (reviewStatus !== 'all') logFilter.reviewStatus = reviewStatus;
  if (faceResult !== 'all') logFilter.faceResult = faceResult;

  const [
    totalActiveMembers,
    totalEnrolledMembers,
    successfulVerifications,
    failedVerifications,
    pendingManualReviews,
    livenessFailures,
    items,
    totalLogs,
  ] = await Promise.all([
    Member.countDocuments({ ...orgScope, status: 'active' }),
    FaceProfile.countDocuments({ ...orgScope, enrollmentStatus: 'enrolled' }),
    FaceVerificationLog.countDocuments({ ...orgScope, faceResult: 'VERIFIED' }),
    FaceVerificationLog.countDocuments({
      ...orgScope,
      faceResult: { $in: ['NO_MATCH', 'NO_FACE_DETECTED', 'MULTIPLE_FACES', 'LOW_IMAGE_QUALITY'] },
    }),
    FaceVerificationLog.countDocuments({ ...orgScope, reviewStatus: 'pending_manual_review' }),
    FaceVerificationLog.countDocuments({ ...orgScope, livenessResult: 'FAILED' }),
    FaceVerificationLog.find(logFilter)
      .populate('memberId', 'memberId fullName mobile email')
      .populate('meetingId', 'title meetingDate')
      .populate('attendanceId', 'status selfieStorageKey')
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .lean(),
    FaceVerificationLog.countDocuments(logFilter),
  ]);

  const formattedItems = items.map((item) => ({
    ...item,
    id: item._id,
    selfieUrl: item.attendanceId?.selfieStorageKey
      ? createSignedSelfiePath(item.attendanceId.selfieStorageKey)
      : '',
  }));

  return sendSuccess(res, {
    message: 'Face verification dashboard & history retrieved',
    data: {
      stats: {
        totalActiveMembers,
        totalEnrolledMembers,
        membersWithoutEnrollment: Math.max(0, totalActiveMembers - totalEnrolledMembers),
        successfulVerifications,
        failedVerifications,
        pendingManualReviews,
        livenessFailures,
      },
      items: formattedItems,
    },
    meta: {
      page: pageNum,
      limit: limitNum,
      total: totalLogs,
      totalPages: Math.max(1, Math.ceil(totalLogs / limitNum)),
    },
  });
});

const reviewFaceVerificationLog = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { decision, remarks = '' } = req.body;

  if (!['approve', 'reject'].includes(decision)) {
    throw new AppError('Decision must be approve or reject', 400, 'VALIDATION_ERROR');
  }

  const log = await FaceVerificationLog.findById(id);
  if (!log) {
    throw new AppError('Face verification log not found', 404, 'LOG_NOT_FOUND');
  }

  log.reviewStatus = decision === 'approve' ? 'approved' : 'rejected';
  log.reviewedBy = req.user._id;
  log.reviewedAt = new Date();
  if (remarks) {
    log.remarks = remarks.trim();
  }
  await log.save();

  if (log.attendanceId) {
    const attendance = await Attendance.findById(log.attendanceId);
    if (attendance) {
      attendance.status = decision === 'approve' ? (attendance.isLate ? 'late' : 'present') : 'rejected';
      attendance.reviewedBy = req.user._id;
      attendance.reviewedAt = new Date();
      if (decision === 'reject' && remarks) {
        attendance.rejectionRemarks = remarks.trim();
      }
      await attendance.save();
      if (attendance.memberId) {
        await recalculateMemberSummary(attendance.memberId, attendance.organizationId);
      }
    }
  }

  await recordAudit({
    actorId: req.user._id,
    action: 'FACE_VERIFICATION_MANUAL_REVIEW',
    entityType: 'FaceVerificationLog',
    entityId: log._id,
    reason: remarks,
    after: { reviewStatus: log.reviewStatus },
    req,
  });

  return sendSuccess(res, {
    message: `Verification ${decision === 'approve' ? 'approved' : 'rejected'}`,
    data: { log: { ...log.toObject(), id: log._id } },
  });
});

module.exports = {
  getFaceStatus,
  enrollFace,
  deleteFaceProfile,
  createChallenge,
  submitLiveness,
  verifyFace,
  getFaceVerificationHistory,
  reviewFaceVerificationLog,
};
