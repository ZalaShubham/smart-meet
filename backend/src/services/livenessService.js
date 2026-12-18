const crypto = require('crypto');
const LivenessChallenge = require('../models/LivenessChallenge');
const { faceSettings } = require('../config/faceConfig');
const faceRecognitionService = require('./faceRecognitionService');
const { recordAudit } = require('./auditService');
const AppError = require('../utils/AppError');

const ACTION_POOL = ['blink', 'turn_left', 'turn_right', 'look_up'];

function pickRandomChallenges() {
  const pool = [...ACTION_POOL];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return [pool[0], pool[1], 'center'];
}

async function createLivenessChallenge({ userId, memberId }) {
  const sessionId = crypto.randomBytes(24).toString('hex');
  const nonce = crypto.randomBytes(16).toString('hex');
  const challenges = pickRandomChallenges();
  const expiresAt = new Date(Date.now() + faceSettings.challengeExpirySeconds * 1000);

  const doc = await LivenessChallenge.create({
    sessionId,
    nonce,
    userId,
    memberId,
    challenges,
    expiresAt,
    maxAttempts: faceSettings.maxAttempts,
  });

  return {
    sessionId: doc.sessionId,
    nonce: doc.nonce,
    challenges: doc.challenges,
    expiresAt: doc.expiresAt,
    maxAttempts: doc.maxAttempts,
  };
}

function validateChallengeTelemetry(challenges, frames = []) {
  if (!Array.isArray(frames) || frames.length < 4) {
    return { passed: false, reason: 'Insufficient frame sequence submitted for liveness' };
  }

  // Verify strictly increasing timestamps
  for (let i = 1; i < frames.length; i += 1) {
    if (Number(frames[i].timestamp) <= Number(frames[i - 1].timestamp)) {
      return { passed: false, reason: 'Invalid or non-monotonic frame timestamps' };
    }
  }

  const yaws = frames.map((f) => Number(f.yawDeg || 0));
  const pitches = frames.map((f) => Number(f.pitchDeg || 0));
  const ears = frames.map((f) => Number(f.eyeAspectRatio || 0.3));
  const blinks = frames.some((f) => Boolean(f.isBlinking));

  const minYaw = Math.min(...yaws);
  const maxYaw = Math.max(...yaws);
  const minPitch = Math.min(...pitches);
  const maxPitch = Math.max(...pitches);
  const minEar = Math.min(...ears);
  const maxEar = Math.max(...ears);

  for (const ch of challenges) {
    if (ch === 'blink' && !blinks && maxEar - minEar < 0.05) {
      return { passed: false, reason: 'Eye blink challenge was not observed' };
    }
    if (ch === 'turn_left' && maxYaw - minYaw < 8 && minYaw > -8 && maxYaw < 8) {
      return { passed: false, reason: 'Left head turn movement was not observed' };
    }
    if (ch === 'turn_right' && maxYaw - minYaw < 8 && maxYaw < 8 && minYaw > -8) {
      return { passed: false, reason: 'Right head turn movement was not observed' };
    }
    if (ch === 'look_up' && maxPitch - minPitch < 6 && Math.abs(minPitch) < 6 && Math.abs(maxPitch) < 6) {
      return { passed: false, reason: 'Look-up head movement was not observed' };
    }
    if (ch === 'center') {
      const last = frames[frames.length - 1];
      if (Math.abs(Number(last.yawDeg || 0)) > 20) {
        return { passed: false, reason: 'Face did not return to center position' };
      }
    }
  }

  return { passed: true, reason: '' };
}

async function evaluateLivenessSubmission({
  sessionId,
  nonce,
  frames,
  keyframeBuffer = null,
  keyframeMimeType = 'image/jpeg',
  userId,
  req = null,
}) {
  const challengeDoc = await LivenessChallenge.findOne({ sessionId });
  if (!challengeDoc) {
    throw new AppError('Liveness challenge session not found', 404, 'CHALLENGE_NOT_FOUND');
  }

  if (challengeDoc.userId.toString() !== userId.toString()) {
    throw new AppError('Liveness session does not belong to current user', 403, 'FORBIDDEN');
  }

  if (challengeDoc.used) {
    await recordAudit({
      actorId: userId,
      action: 'LIVENESS_REPLAY_BLOCKED',
      entityType: 'LivenessChallenge',
      entityId: challengeDoc._id,
      reason: 'Attempted replay of already-used liveness challenge',
      req,
    });
    throw new AppError('Liveness challenge has already been used', 409, 'CHALLENGE_REPLAYED');
  }

  if (new Date(challengeDoc.expiresAt) < new Date()) {
    challengeDoc.status = 'expired';
    challengeDoc.livenessResult = 'FAILED';
    await challengeDoc.save();
    throw new AppError('Liveness challenge expired. Please request a new challenge.', 400, 'CHALLENGE_EXPIRED');
  }

  if (challengeDoc.nonce !== nonce) {
    throw new AppError('Invalid liveness challenge nonce', 400, 'INVALID_NONCE');
  }

  if (challengeDoc.attempts >= challengeDoc.maxAttempts) {
    throw new AppError('Maximum liveness attempts exceeded', 429, 'MAX_ATTEMPTS_EXCEEDED');
  }

  challengeDoc.attempts += 1;

  const telemetryCheck = validateChallengeTelemetry(challengeDoc.challenges, frames);
  let antispoofScore = null;
  let humanLivenessScore = null;

  if (keyframeBuffer) {
    const faceFeatures = await faceRecognitionService.extractSingleFaceFeatures(
      keyframeBuffer,
      keyframeMimeType
    );
    if (faceFeatures.status !== 'OK') {
      challengeDoc.failureReason = faceFeatures.reason;
      await challengeDoc.save();
      return {
        livenessResult: 'FAILED',
        reason: faceFeatures.reason,
        attemptsRemaining: Math.max(0, challengeDoc.maxAttempts - challengeDoc.attempts),
        antispoofScore: null,
        humanLivenessScore: null,
      };
    }
    antispoofScore = faceFeatures.antispoofScore;
    humanLivenessScore = faceFeatures.livenessScore;
  }

  challengeDoc.antispoofScore = antispoofScore;
  challengeDoc.humanLivenessScore = humanLivenessScore;

  if (!telemetryCheck.passed) {
    challengeDoc.status = challengeDoc.attempts >= challengeDoc.maxAttempts ? 'manual_review' : 'failed';
    challengeDoc.livenessResult =
      challengeDoc.attempts >= challengeDoc.maxAttempts ? 'MANUAL_REVIEW' : 'FAILED';
    challengeDoc.failureReason = telemetryCheck.reason;
    await challengeDoc.save();

    await recordAudit({
      actorId: userId,
      action: 'LIVENESS_FAILED',
      entityType: 'LivenessChallenge',
      entityId: challengeDoc._id,
      reason: telemetryCheck.reason,
      req,
    });

    return {
      livenessResult: challengeDoc.livenessResult,
      reason: telemetryCheck.reason,
      attemptsRemaining: Math.max(0, challengeDoc.maxAttempts - challengeDoc.attempts),
      antispoofScore,
      humanLivenessScore,
    };
  }

  // Evaluate Human anti-spoofing signal cautiously: if clearly low (< 0.4), escalate to MANUAL_REVIEW
  if (antispoofScore !== null && antispoofScore < 0.4) {
    challengeDoc.used = true;
    challengeDoc.status = 'manual_review';
    challengeDoc.livenessResult = 'MANUAL_REVIEW';
    challengeDoc.failureReason = 'Anti-spoofing score below threshold; escalated for manual review';
    await challengeDoc.save();
    return {
      livenessResult: 'MANUAL_REVIEW',
      reason: challengeDoc.failureReason,
      attemptsRemaining: 0,
      antispoofScore,
      humanLivenessScore,
    };
  }

  challengeDoc.used = true;
  challengeDoc.status = 'passed';
  challengeDoc.livenessResult = 'PASSED';
  challengeDoc.failureReason = '';
  await challengeDoc.save();

  return {
    livenessResult: 'PASSED',
    reason: 'Liveness challenge sequence verified',
    attemptsRemaining: 0,
    antispoofScore,
    humanLivenessScore,
  };
}

module.exports = {
  createLivenessChallenge,
  evaluateLivenessSubmission,
  validateChallengeTelemetry,
};
