const mongoose = require('mongoose');

const passkeyCredentialSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    credentialId: {
      type: String,
      required: true,
    },
    publicKey: {
      type: String,
      required: true,
    },
    counter: {
      type: Number,
      default: 0,
    },
    transports: {
      type: [String],
      default: [],
    },
    deviceName: {
      type: String,
      default: 'Device Passkey',
    },
  },
  { timestamps: true }
);

passkeyCredentialSchema.index({ credentialId: 1 }, { unique: true });
passkeyCredentialSchema.index({ userId: 1 });

module.exports = mongoose.model('PasskeyCredential', passkeyCredentialSchema);
