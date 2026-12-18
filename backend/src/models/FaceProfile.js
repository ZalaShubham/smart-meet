const mongoose = require('mongoose');

const encryptedTemplateSchema = new mongoose.Schema(
  {
    iv: { type: String, required: true },
    authTag: { type: String, required: true },
    ciphertext: { type: String, required: true },
  },
  { _id: false }
);

const faceProfileSchema = new mongoose.Schema(
  {
    memberId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Member',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    encryptedEmbeddings: {
      type: [encryptedTemplateSchema],
      default: [],
      select: false,
    },
    sampleCount: {
      type: Number,
      default: 0,
    },
    modelVersion: {
      type: String,
      required: true,
      default: 'human-3.3.6-v1',
    },
    consentGiven: {
      type: Boolean,
      required: true,
      default: false,
    },
    consentAt: {
      type: Date,
      default: null,
    },
    consentWithdrawnAt: {
      type: Date,
      default: null,
    },
    enrollmentStatus: {
      type: String,
      enum: ['not_enrolled', 'enrolled', 'withdrawn', 'deleted'],
      default: 'not_enrolled',
    },
    lastVerifiedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.encryptedEmbeddings;
        delete ret.__v;
        return ret;
      },
    },
  }
);

faceProfileSchema.index({ memberId: 1 }, { unique: true });
faceProfileSchema.index({ userId: 1 });
faceProfileSchema.index({ organizationId: 1, enrollmentStatus: 1 });

module.exports = mongoose.model('FaceProfile', faceProfileSchema);
