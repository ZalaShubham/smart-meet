const mongoose = require('mongoose');

const organizationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Organization name is required'],
      trim: true,
      maxlength: [150, 'Organization name cannot exceed 150 characters'],
    },
    code: {
      type: String,
      required: [true, 'Organization code is required'],
      trim: true,
      uppercase: true,
      maxlength: [32, 'Organization code cannot exceed 32 characters'],
    },
    type: {
      type: String,
      enum: ['organization', 'society', 'community', 'club', 'educational', 'other'],
      default: 'organization',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    address: {
      type: String,
      trim: true,
      maxlength: 300,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  {
    timestamps: true,
  }
);

organizationSchema.index({ code: 1 }, { unique: true });
organizationSchema.index({ name: 1 });
organizationSchema.index({ isActive: 1 });

module.exports = mongoose.model('Organization', organizationSchema);
