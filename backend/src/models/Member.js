const mongoose = require('mongoose');

const memberSchema = new mongoose.Schema(
  {
    memberId: {
      type: String,
      required: [true, 'Unique Member ID is required'],
      trim: true,
      uppercase: true,
      maxlength: [40, 'Member ID cannot exceed 40 characters'],
    },
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters'],
      maxlength: [120, 'Full name cannot exceed 120 characters'],
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      maxlength: [150, 'Email cannot exceed 150 characters'],
    },
    mobile: {
      type: String,
      required: [true, 'Mobile number is required'],
      trim: true,
      maxlength: [20, 'Mobile number cannot exceed 20 characters'],
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: [true, 'Organization is required'],
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    profilePhotoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'inactive', 'suspended'],
      default: 'active',
    },
    registrationDate: {
      type: Date,
      default: Date.now,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    optOutWhatsApp: {
      type: Boolean,
      default: false,
    },
    optOutEmail: {
      type: Boolean,
      default: false,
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

// Prevent duplicate Member IDs and duplicate mobile numbers within the same organization
memberSchema.index({ organizationId: 1, memberId: 1 }, { unique: true });
memberSchema.index({ organizationId: 1, mobile: 1 }, { unique: true });
memberSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
memberSchema.index({ fullName: 'text', email: 'text', memberId: 'text', mobile: 'text' });

module.exports = mongoose.model('Member', memberSchema);
