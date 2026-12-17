const mongoose = require('mongoose');

const qrTokenSchema = new mongoose.Schema(
  {
    meetingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Meeting',
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    isRevoked: {
      type: Boolean,
      default: false,
    },
    oneTimeUse: {
      type: Boolean,
      default: false,
    },
    usedByIdentifiers: {
      type: [String],
      default: [],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

qrTokenSchema.index({ tokenHash: 1 }, { unique: true });
qrTokenSchema.index({ meetingId: 1, expiresAt: -1 });

module.exports = mongoose.model('QRToken', qrTokenSchema);
