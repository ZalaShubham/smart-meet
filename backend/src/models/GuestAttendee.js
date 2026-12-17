const mongoose = require('mongoose');

const guestAttendeeSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    fullName: {
      type: String,
      required: [true, 'Guest name is required'],
      trim: true,
      maxlength: 120,
    },
    mobile: {
      type: String,
      required: [true, 'Guest mobile number is required'],
      trim: true,
      maxlength: 20,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
    },
    purpose: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    invitedByName: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

guestAttendeeSchema.index({ organizationId: 1, createdAt: -1 });
guestAttendeeSchema.index({ organizationId: 1, mobile: 1 });

module.exports = mongoose.model('GuestAttendee', guestAttendeeSchema);
