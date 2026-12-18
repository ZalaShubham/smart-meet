const mongoose = require('mongoose');

const livenessChallengeSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: true,
    },
    nonce: {
      type: String,
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    memberId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      required: true,
    },
    challenges: {
      type: [String],
      enum: ['blink', 'turn_left', 'turn_right', 'look_up', 'center'],
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      default: 3,
    },
    used: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['pending', 'passed', 'failed', 'manual_review', 'expired'],
      default: 'pending',
    },
    livenessResult: {
      type: String,
      enum: ['PASSED', 'FAILED', 'MANUAL_REVIEW', 'NOT_CHECKED'],
      default: 'NOT_CHECKED',
    },
    antispoofScore: {
      type: Number,
      default: null,
    },
    humanLivenessScore: {
      type: Number,
      default: null,
    },
    failureReason: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

livenessChallengeSchema.index({ sessionId: 1 }, { unique: true });
livenessChallengeSchema.index({ userId: 1, createdAt: -1 });
livenessChallengeSchema.index({ expiresAt: 1 });

module.exports = mongoose.model('LivenessChallenge', livenessChallengeSchema);
