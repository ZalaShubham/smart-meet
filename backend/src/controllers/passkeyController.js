const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require('@simplewebauthn/server');
const PasskeyCredential = require('../models/PasskeyCredential');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

// In-memory short-lived challenge store (keyed by userId)
const challengeStore = new Map();

const listMyPasskeys = asyncHandler(async (req, res) => {
  const credentials = await PasskeyCredential.find({ userId: req.user._id })
    .select('credentialId deviceName createdAt')
    .lean();
  return sendSuccess(res, {
    message: 'Registered passkeys retrieved',
    data: { items: credentials.map((c) => ({ ...c, id: c._id })) },
  });
});

const getRegistrationOptions = asyncHandler(async (req, res) => {
  const existing = await PasskeyCredential.find({ userId: req.user._id }).lean();

  const options = await generateRegistrationOptions({
    rpName: env.webauthn.rpName,
    rpID: env.webauthn.rpId,
    userName: req.user.email,
    userDisplayName: req.user.name,
    attestationType: 'none',
    excludeCredentials: existing.map((c) => ({
      id: c.credentialId,
      transports: c.transports,
    })),
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'preferred',
    },
  });

  challengeStore.set(`reg:${req.user._id}`, {
    challenge: options.challenge,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  return sendSuccess(res, {
    message: 'Passkey registration options generated',
    data: { options },
  });
});

const verifyRegistration = asyncHandler(async (req, res) => {
  const { response, deviceName = 'Device Passkey' } = req.body;
  const entry = challengeStore.get(`reg:${req.user._id}`);
  if (!entry || entry.expiresAt < Date.now()) {
    throw new AppError('Passkey registration challenge expired', 400, 'CHALLENGE_EXPIRED');
  }

  const verification = await verifyRegistrationResponse({
    response,
    expectedChallenge: entry.challenge,
    expectedOrigin: env.webauthn.origin,
    expectedRPID: env.webauthn.rpId,
  });

  challengeStore.delete(`reg:${req.user._id}`);

  if (!verification.verified || !verification.registrationInfo) {
    throw new AppError('Passkey verification failed', 400, 'PASSKEY_VERIFY_FAILED');
  }

  const { credential } = verification.registrationInfo;
  await PasskeyCredential.create({
    userId: req.user._id,
    credentialId: credential.id,
    publicKey: Buffer.from(credential.publicKey).toString('base64url'),
    counter: credential.counter,
    transports: credential.transports || [],
    deviceName,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Device passkey registered successfully (no raw biometric data stored)',
  });
});

const getAuthenticationOptions = asyncHandler(async (req, res) => {
  const credentials = await PasskeyCredential.find({ userId: req.user._id }).lean();
  if (credentials.length === 0) {
    throw new AppError('No passkeys registered for this account', 404, 'NO_PASSKEYS');
  }

  const options = await generateAuthenticationOptions({
    rpID: env.webauthn.rpId,
    allowCredentials: credentials.map((c) => ({
      id: c.credentialId,
      transports: c.transports,
    })),
    userVerification: 'preferred',
  });

  challengeStore.set(`auth:${req.user._id}`, {
    challenge: options.challenge,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  return sendSuccess(res, {
    message: 'Passkey authentication options generated',
    data: { options },
  });
});

const verifyAuthentication = asyncHandler(async (req, res) => {
  const { response } = req.body;
  const entry = challengeStore.get(`auth:${req.user._id}`);
  if (!entry || entry.expiresAt < Date.now()) {
    throw new AppError('Passkey challenge expired', 400, 'CHALLENGE_EXPIRED');
  }

  const cred = await PasskeyCredential.findOne({
    userId: req.user._id,
    credentialId: response?.id,
  });
  if (!cred) {
    throw new AppError('Passkey credential not found', 404, 'CREDENTIAL_NOT_FOUND');
  }

  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: entry.challenge,
    expectedOrigin: env.webauthn.origin,
    expectedRPID: env.webauthn.rpId,
    credential: {
      id: cred.credentialId,
      publicKey: new Uint8Array(Buffer.from(cred.publicKey, 'base64url')),
      counter: cred.counter,
      transports: cred.transports,
    },
  });

  challengeStore.delete(`auth:${req.user._id}`);

  if (!verification.verified) {
    throw new AppError('Biometric passkey verification failed', 400, 'PASSKEY_AUTH_FAILED');
  }

  cred.counter = verification.authenticationInfo.newCounter;
  await cred.save();

  return sendSuccess(res, {
    message: 'Device passkey verified',
    data: { verified: true },
  });
});

module.exports = {
  listMyPasskeys,
  getRegistrationOptions,
  verifyRegistration,
  getAuthenticationOptions,
  verifyAuthentication,
};
