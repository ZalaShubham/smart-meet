const mongoose = require('mongoose');

const invitationSchema = new mongoose.Schema(
  {
    meetingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Meeting',
      required: true,
    },
    memberId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      required: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'sent', 'delivered', 'failed', 'accepted', 'declined'],
      default: 'pending',
    },
    whatsappStatus: {
      type: String,
      enum: ['not_sent', 'pending', 'sent', 'delivered', 'failed', 'skipped'],
      default: 'not_sent',
    },
    emailStatus: {
      type: String,
      enum: ['not_sent', 'pending', 'sent', 'delivered', 'failed', 'skipped'],
      default: 'not_sent',
    },
    isExcused: {
      type: Boolean,
      default: false,
    },
    excuseReason: {
      type: String,
      trim: true,
      default: '',
    },
    excuseApprovedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    sentAt: { type: Date, default: null },
    respondedAt: { type: Date, default: null },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

invitationSchema.index({ meetingId: 1, memberId: 1 }, { unique: true });
invitationSchema.index({ memberId: 1, status: 1 });
invitationSchema.index({ meetingId: 1, status: 1 });

module.exports = mongoose.model('Invitation', invitationSchema);
