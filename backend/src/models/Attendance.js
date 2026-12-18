const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    meetingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Meeting',
      required: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    memberId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      default: null,
    },
    guestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GuestAttendee',
      default: null,
    },
    attendeeType: {
      type: String,
      enum: ['member', 'guest'],
      default: 'member',
    },
    guestName: { type: String, trim: true, default: '' },
    guestMobile: { type: String, trim: true, default: '' },
    status: {
      type: String,
      enum: ['pending_verification', 'present', 'late', 'absent', 'excused', 'rejected'],
      default: 'pending_verification',
    },
    checkInTime: {
      type: Date,
      default: null,
    },
    isLate: {
      type: Boolean,
      default: false,
    },
    verificationMethod: {
      type: String,
      enum: [
        'qr_selfie',
        'qr_selfie_passkey',
        'qr_face_liveness',
        'qr_biometric_declined_manual',
        'manual_admin',
        'auto_absent',
      ],
      default: 'qr_selfie',
    },
    selfieStorageKey: {
      type: String,
      default: '',
    },
    selfieMimeType: {
      type: String,
      default: '',
    },
    consentGiven: {
      type: Boolean,
      default: false,
    },
    gpsSignal: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      distanceMeters: { type: Number, default: null },
      withinVenue: { type: Boolean, default: null },
    },
    suspiciousFlag: {
      type: Boolean,
      default: false,
    },
    suspiciousReason: {
      type: String,
      default: '',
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
    rejectionRemarks: {
      type: String,
      trim: true,
      default: '',
    },
    isManualOverride: {
      type: Boolean,
      default: false,
    },
    manualReason: {
      type: String,
      trim: true,
      default: '',
    },
    qrTokenId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QRToken',
      default: null,
    },
  },
  { timestamps: true }
);

// Prevent duplicate attendance per member per meeting (for non-guest members)
attendanceSchema.index(
  { meetingId: 1, memberId: 1 },
  {
    unique: true,
    partialFilterExpression: { memberId: { $type: 'objectId' } },
  }
);
attendanceSchema.index({ meetingId: 1, status: 1 });
attendanceSchema.index({ memberId: 1, createdAt: -1 });
attendanceSchema.index({ organizationId: 1, status: 1 });

module.exports = mongoose.model('Attendance', attendanceSchema);
