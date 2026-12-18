const mongoose = require('mongoose');

const consentRecordSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    memberId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      default: null,
    },
    consentType: {
      type: String,
      enum: [
        'selfie_verification',
        'gps_risk_signal',
        'whatsapp_notifications',
        'email_notifications',
        'face_biometric_enrollment',
        'face_verification',
      ],
      required: true,
    },
    granted: {
      type: Boolean,
      required: true,
    },
    grantedAt: {
      type: Date,
      default: Date.now,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    ipAddress: {
      type: String,
      default: '',
    },
    contextRef: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

consentRecordSchema.index({ memberId: 1, consentType: 1 });
consentRecordSchema.index({ userId: 1, consentType: 1 });

module.exports = mongoose.model('ConsentRecord', consentRecordSchema);
