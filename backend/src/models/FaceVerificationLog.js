const mongoose = require('mongoose');

const faceVerificationLogSchema = new mongoose.Schema(
  {
    memberId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    meetingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Meeting',
      default: null,
    },
    attendanceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Attendance',
      default: null,
    },
    faceResult: {
      type: String,
      enum: [
        'VERIFIED',
        'NO_MATCH',
        'NO_FACE_DETECTED',
        'MULTIPLE_FACES',
        'LOW_IMAGE_QUALITY',
        'ENROLLMENT_REQUIRED',
        'MANUAL_REVIEW',
      ],
      required: true,
    },
    livenessResult: {
      type: String,
      enum: ['PASSED', 'FAILED', 'MANUAL_REVIEW', 'NOT_CHECKED'],
      default: 'NOT_CHECKED',
    },
    similarityScore: {
      type: Number,
      default: null,
    },
    thresholdUsed: {
      type: Number,
      default: null,
    },
    antispoofScore: {
      type: Number,
      default: null,
    },
    humanLivenessScore: {
      type: Number,
      default: null,
    },
    processingTimeMs: {
      type: Number,
      default: 0,
    },
    reviewStatus: {
      type: String,
      enum: ['auto_approved', 'pending_manual_review', 'approved', 'rejected'],
      default: 'pending_manual_review',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
);

faceVerificationLogSchema.index({ organizationId: 1, createdAt: -1 });
faceVerificationLogSchema.index({ memberId: 1, createdAt: -1 });
faceVerificationLogSchema.index({ reviewStatus: 1, createdAt: -1 });

module.exports = mongoose.model('FaceVerificationLog', faceVerificationLogSchema);
